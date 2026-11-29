package com.telecom.support.analytics;

import com.telecom.support.analytics.CaseReportService.Params;
import com.telecom.support.analytics.ReportFilterValidator.Resolved;
import com.telecom.support.audit.AuditEvent.Outcome;
import com.telecom.support.audit.AuditService;
import com.telecom.support.common.error.ApiExceptions.TooManyRequestsException;
import com.telecom.support.identity.CurrentUser;
import com.telecom.support.identity.Permissions;
import com.telecom.support.servicecase.CaseReporting;
import com.telecom.support.servicecase.CaseReporting.CaseReportRow;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.OutputStream;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * CSV case export A7 (design 05-business backend §3.1, §7; BUS-03.3/03.4, XC-06, NFR-PRIV). Synchronous, in the request thread,
 * in one read-only REPEATABLE READ transaction: the count is the first case read and fixes the snapshot the keyset pages
 * follow. {@code REPORT_EXPORTED} is committed (independent tx) before the first byte; a later stream error adds
 * {@code REPORT_EXPORT_FAILED}. Logs carry the row count only, never cell values.
 */
@Service
class CaseExportService {

    private static final Logger log = LoggerFactory.getLogger(CaseExportService.class);

    static final String AUDIT_EXPORTED = "REPORT_EXPORTED";
    static final String AUDIT_FAILED = "REPORT_EXPORT_FAILED";
    static final int PAGE = 1000;

    static final List<String> BASE_COLUMNS = List.of("reference", "caseType", "channel", "topCategoryName", "categoryName",
            "severity", "status", "publicStatus", "teamName", "assigneeName", "createdAt", "firstAssignedAt", "responseDueAt",
            "slaDueAt", "resolvedAt", "closedAt", "closureType", "reopenCount", "updatedAt", "overdue", "contactMsisdnMasked");
    static final List<String> PII_COLUMNS = List.of("customerRef", "customerName", "accountRef", "contactMsisdn");

    private static final DateTimeFormatter CELL_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX");
    private static final DateTimeFormatter FILE_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final CaseReporting reporting;
    private final CaseReportService reports;
    private final ReportPeriod periods;
    private final ExportGate gate;
    private final AuditService audit;
    private final AnalyticsProperties properties;

    CaseExportService(CaseReporting reporting, CaseReportService reports, ReportPeriod periods, ExportGate gate,
                      AuditService audit, AnalyticsProperties properties) {
        this.reporting = reporting;
        this.reports = reports;
        this.periods = periods;
        this.gate = gate;
        this.audit = audit;
        this.properties = properties;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public void export(Params p, boolean includePii, CurrentUser actor, HttpServletResponse response) throws IOException {
        if (includePii && !actor.has(Permissions.REPORTS_EXPORT_PII)) {
            // ACCESS_DENIED via the 01 AccessDeniedListener / DeniedAccessRecorder; no file
            throw new AccessDeniedException("Case export with includePii needs reports.export.pii");
        }
        Resolved r = reports.resolve(p);
        List<String> columns = new ArrayList<>(BASE_COLUMNS);
        if (includePii) {
            columns.addAll(PII_COLUMNS);
        }
        ExportGate.Permit permit;
        try {
            permit = gate.acquire(actor.id());
        } catch (TooManyRequestsException e) {
            failed(actor, r, includePii, "rate_limited", 0);
            throw e;
        }
        try (permit) {
            long count = reporting.count(r.query());
            int max = properties.export().maxRows();
            if (count > max) {
                permit.refund();
                failed(actor, r, includePii, "too_large", count);
                throw new ExportTooLargeException(count, max);
            }
            Map<String, Object> details = details(r, includePii);
            details.put("scope", "ORGANISATION");
            details.put("rowCount", count);
            details.put("columns", columns);
            audit.recordIndependently(AUDIT_EXPORTED, Outcome.SUCCESS, actor.id(), actor.getUsername(), "REPORT", "CASES",
                    details);
            stream(r, includePii, columns, count, actor, response);
        }
    }

    private void stream(Resolved r, boolean includePii, List<String> columns, long count, CurrentUser actor,
                        HttpServletResponse response) throws IOException {
        Instant now = periods.clock().instant();
        String filename = "cases_" + r.echo().from() + "_" + r.echo().to() + "_"
                + FILE_TIME.format(now.atZone(periods.zone())) + ".csv";
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType("text/csv; charset=UTF-8");
        response.setHeader("Content-Disposition", "attachment; filename=\"" + filename + "\"");
        response.setHeader("Cache-Control", "no-store");
        long written = 0;
        try {
            OutputStream out = response.getOutputStream();
            out.write(CsvWriter.BOM);
            out.write(CsvWriter.line(columns));
            long afterId = 0;
            while (true) {
                List<CaseReportRow> page = reporting.exportPage(r.query(), afterId, PAGE, includePii, now);
                for (CaseReportRow row : page) {
                    out.write(CsvWriter.line(cells(row, includePii)));
                    written++;
                }
                out.flush();
                if (page.size() < PAGE) {
                    break;
                }
                afterId = page.get(page.size() - 1).id();
            }
            log.info("Case export finished: {} of {} rows", written, count);
        } catch (IOException e) {
            // the client went away mid-download: nothing more can be sent; audited, logged without a stack trace
            log.info("Case export aborted by the client after {} of {} rows", written, count);
            failed(actor, r, includePii, "stream_error", written);
        } catch (RuntimeException e) {
            log.warn("Case export stream failed after {} of {} rows: {}", written, count, e.getClass().getSimpleName());
            failed(actor, r, includePii, "stream_error", written);
            if (response.isCommitted()) {
                // no problem document can follow CSV bytes: abort the connection so the client sees a failed download
                throw new ExportAbortedException(e);
            }
            throw e;
        }
    }

    private List<String> cells(CaseReportRow r, boolean includePii) {
        List<String> c = new ArrayList<>(List.of(r.reference(), r.caseType(), r.channel(), nz(r.topCategoryName()),
                nz(r.categoryName()), r.severity(), r.status(), r.publicStatus(), nz(r.teamName()), nz(r.assigneeName()),
                time(r.createdAt()), time(r.firstAssignedAt()), time(r.responseDueAt()), time(r.slaDueAt()),
                time(r.resolvedAt()), time(r.closedAt()), nz(r.closureType()), String.valueOf(r.reopenCount()),
                time(r.updatedAt()), String.valueOf(r.overdue()), nz(r.contactMsisdnMasked())));
        if (includePii) {
            c.add(nz(r.customerRef()));
            c.add(nz(r.customerName()));
            c.add(nz(r.accountRef()));
            c.add(nz(r.contactMsisdn()));
        }
        return c;
    }

    private String time(Instant t) {
        return t == null ? "" : CELL_TIME.format(t.atZone(periods.zone()));
    }

    private static String nz(String v) {
        return v == null ? "" : v;
    }

    private Map<String, Object> details(Resolved r, boolean includePii) {
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("reportType", "CASES");
        details.put("fileType", "CSV");
        details.put("filters", r.echo());
        details.put("includesPii", includePii);
        return details;
    }

    private void failed(CurrentUser actor, Resolved r, boolean includePii, String reason, long rowCount) {
        Map<String, Object> details = details(r, includePii);
        details.put("reason", reason);
        details.put("rowCount", rowCount);
        audit.recordIndependently(AUDIT_FAILED, Outcome.FAILURE, actor.id(), actor.getUsername(), "REPORT", "CASES", details);
    }
}
