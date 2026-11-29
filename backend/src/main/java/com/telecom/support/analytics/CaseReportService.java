package com.telecom.support.analytics;

import com.telecom.support.analytics.ReportFilterValidator.Resolved;
import com.telecom.support.analytics.ReportViews.CaseHistoryEntry;
import com.telecom.support.analytics.ReportViews.ReportCaseHistory;
import com.telecom.support.analytics.ReportViews.ReportCasePage;
import com.telecom.support.analytics.ReportViews.ReportCaseRowView;
import com.telecom.support.audit.AuditEvent.Outcome;
import com.telecom.support.audit.AuditService;
import com.telecom.support.audit.AuditService.EntityEvent;
import com.telecom.support.common.error.ApiExceptions.BadRequestException;
import com.telecom.support.identity.CurrentUser;
import com.telecom.support.identity.Permissions;
import com.telecom.support.servicecase.CaseReporting;
import com.telecom.support.servicecase.CaseReporting.CaseActivityEntry;
import com.telecom.support.servicecase.CaseReporting.CaseReportRow;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Audit case list A5 and case history A6 (design 05-business backend R5–R8; BUS-02.2, BUS-03.1/03.2, NFR-PRIV). Organisation
 * scope; customer fields and free-text audit details only for {@code reports.export.pii} holders, and showing them writes
 * {@code REPORT_PII_VIEWED} (R8, independent transaction).
 */
@Service
class CaseReportService {

    static final String DEFAULT_PERIOD = "CUSTOM";
    static final int DEFAULT_PAGE_SIZE = 20;
    static final int HISTORY_AUDIT_LIMIT = 200;
    static final int MAX_HISTORY_ENTRIES = 400;
    static final java.util.regex.Pattern REFERENCE = java.util.regex.Pattern.compile("SR-\\d{8}-\\d{6}");
    static final String AUDIT_PII_VIEWED = "REPORT_PII_VIEWED";

    /** R7 audit {@code details} keys shown to every {@code audit.read} holder; user ids become names. */
    static final Set<String> SAFE_DETAIL_KEYS = Set.of("mode", "from", "to", "closureType", "source");
    static final Set<String> USER_DETAIL_KEYS = Set.of("fromUserId", "toUserId");
    /** Free text that may hold personal data (04 OQ 17): only with {@code reports.export.pii}. */
    static final Set<String> FREE_TEXT_KEYS = Set.of("reason", "remarks");

    private final CaseReporting reporting;
    private final ReportPeriod periods;
    private final ReportFilterValidator filters;
    private final AuditService audit;

    CaseReportService(CaseReporting reporting, ReportPeriod periods, ReportFilterValidator filters, AuditService audit) {
        this.reporting = reporting;
        this.periods = periods;
        this.filters = filters;
        this.audit = audit;
    }

    /** The A5 / A7 filter parameters. */
    record Params(String period, LocalDate from, LocalDate to, String categoryCode, List<String> severity, String caseType,
                  List<String> status, String metric) {}

    Resolved resolve(Params p) {
        ReportWindow w = periods.resolve(p.period(), p.from(), p.to(), DEFAULT_PERIOD);
        return filters.resolve(w, p.categoryCode(), p.severity(), p.caseType(), p.status(), p.metric());
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ReportCasePage search(Params p, Integer page, Integer size, String sort, CurrentUser actor) {
        int pg = page == null ? 0 : page;
        int sz = size == null ? DEFAULT_PAGE_SIZE : size;
        if (pg < 0 || sz < 1 || sz > CaseReporting.MAX_PAGE_SIZE) {
            throw new BadRequestException("Report page " + page + " size " + size,
                    "Page must be 0 or more and size between 1 and 100.");
        }
        Resolved r = resolve(p);
        boolean pii = actor.has(Permissions.REPORTS_EXPORT_PII);
        Instant now = periods.clock().instant();
        long total = reporting.count(r.query());
        List<CaseReportRow> rows = total == 0 ? List.of() : reporting.search(r.query(), sort, pg, sz, pii, now);
        if (pii && !rows.isEmpty()) {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("endpoint", "A5");
            details.put("filters", r.echo());
            details.put("rowCount", rows.size());
            audit.recordIndependently(AUDIT_PII_VIEWED, Outcome.SUCCESS, actor.id(), actor.getUsername(), "REPORT", "CASES",
                    details);
        }
        int pages = (int) ((total + sz - 1) / sz);
        return new ReportCasePage(rows.stream().map(ReportCaseRowView::of).toList(), pg, sz, total, pages, r.echo(), now);
    }

    /** A6 (R7): the row plus activity (no notes) and the case's audit events, oldest first. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ReportCaseHistory history(String reference, CurrentUser actor) {
        if (reference == null || !REFERENCE.matcher(reference).matches()) {
            throw new BadRequestException("Malformed case reference", "Enter a case reference like SR-20261129-000123.");
        }
        boolean pii = actor.has(Permissions.REPORTS_EXPORT_PII);
        CaseReportRow row = reporting.row(reference, pii, periods.clock().instant());
        List<CaseHistoryEntry> entries = new ArrayList<>();
        for (CaseActivityEntry a : reporting.activity(row.id())) {
            entries.add(new CaseHistoryEntry(a.at(), "ACTIVITY", a.type(), null, a.actorName(), a.fromValue(), a.toValue(),
                    Map.of()));
        }
        List<EntityEvent> events = audit.forEntity("CASE", row.reference(), HISTORY_AUDIT_LIMIT, "REPORT_");
        Map<Long, String> names = reporting.userNames(userIds(events));
        for (EntityEvent e : events) {
            Map<String, String> details = new LinkedHashMap<>();
            e.details().forEach((key, value) -> {
                if (value == null) {
                    return;
                }
                if (SAFE_DETAIL_KEYS.contains(key) || (pii && FREE_TEXT_KEYS.contains(key))) {
                    details.put(key, String.valueOf(value));
                } else if (USER_DETAIL_KEYS.contains(key) && value instanceof Number n) {
                    details.put(key, names.getOrDefault(n.longValue(), "Unknown user"));
                }
            });
            String actorName = e.actorUserId() == null ? null : names.getOrDefault(e.actorUserId(), e.actorUsername());
            entries.add(new CaseHistoryEntry(e.occurredAt(), "AUDIT", e.action(), e.outcome(), actorName,
                    details.get("from"), details.get("to"), details));
        }
        entries.sort(Comparator.comparing(CaseHistoryEntry::at));
        if (entries.size() > MAX_HISTORY_ENTRIES) {
            // contract maxItems: keep the newest entries
            entries = new ArrayList<>(entries.subList(entries.size() - MAX_HISTORY_ENTRIES, entries.size()));
        }
        if (pii) {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("endpoint", "A6");
            details.put("reference", row.reference());
            details.put("rowCount", 1);
            audit.recordIndependently(AUDIT_PII_VIEWED, Outcome.SUCCESS, actor.id(), actor.getUsername(), "CASE",
                    row.reference(), details);
        }
        return new ReportCaseHistory(ReportCaseRowView.of(row), entries);
    }

    private static Set<Long> userIds(List<EntityEvent> events) {
        Set<Long> ids = new HashSet<>();
        for (EntityEvent e : events) {
            if (e.actorUserId() != null) {
                ids.add(e.actorUserId());
            }
            for (String key : USER_DETAIL_KEYS) {
                if (e.details().get(key) instanceof Number n) {
                    ids.add(n.longValue());
                }
            }
        }
        return ids;
    }
}
