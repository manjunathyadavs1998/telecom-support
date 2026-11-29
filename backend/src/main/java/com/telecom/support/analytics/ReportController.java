package com.telecom.support.analytics;

import com.telecom.support.analytics.CaseReportService.Params;
import com.telecom.support.analytics.ReportViews.ReportCaseHistory;
import com.telecom.support.analytics.ReportViews.ReportCasePage;
import com.telecom.support.common.error.ProblemDetailFactory;
import com.telecom.support.identity.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Case reports A5–A7 (design 05-business backend §5; BUS-02.2, BUS-03). A5/A6 need {@code audit.read}; A7 needs
 * {@code reports.export}, and {@code includePii} also {@code reports.export.pii} (checked in {@link CaseExportService}).
 */
@RestController
@RequestMapping("/api/v1/reports")
public class ReportController {

    static final String AUDIT_READ = "hasAuthority(T(com.telecom.support.identity.Permissions).AUDIT_READ)";
    static final String REPORTS_EXPORT = "hasAuthority(T(com.telecom.support.identity.Permissions).REPORTS_EXPORT)";

    /** The {@code CaseExportRequest} schema (A7). Enum values are checked by {@link ReportFilterValidator}. */
    public record CaseExportRequest(String period, LocalDate from, LocalDate to, @Size(max = 32) String categoryCode,
                                    @Size(max = 4) List<String> severity, String caseType, @Size(max = 8) List<String> status,
                                    String metric, Boolean includePii) {}

    private final CaseReportService reports;
    private final CaseExportService exports;
    private final ProblemDetailFactory problems;

    ReportController(CaseReportService reports, CaseExportService exports, ProblemDetailFactory problems) {
        this.reports = reports;
        this.exports = exports;
        this.problems = problems;
    }

    /** A5 (R5, R6, R8). */
    @GetMapping("/cases")
    @PreAuthorize(AUDIT_READ)
    public ReportCasePage cases(@RequestParam(required = false) String period,
                                @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                @RequestParam(required = false) String categoryCode,
                                @RequestParam(required = false) List<String> severity,
                                @RequestParam(required = false) String caseType,
                                @RequestParam(required = false) List<String> status,
                                @RequestParam(required = false) String metric,
                                @RequestParam(required = false) Integer page,
                                @RequestParam(required = false) Integer size,
                                @RequestParam(required = false) String sort) {
        return reports.search(new Params(period, from, to, categoryCode, severity, caseType, status, metric), page, size, sort,
                CurrentUser.require());
    }

    /** A6 (R7, R8). */
    @GetMapping("/cases/{reference}")
    @PreAuthorize(AUDIT_READ)
    public ReportCaseHistory history(@PathVariable String reference) {
        return reports.history(reference, CurrentUser.require());
    }

    /** A7 (§3.1): streams {@code text/csv}; errors before the first byte are problem documents. */
    @PostMapping(value = "/case-exports", consumes = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize(REPORTS_EXPORT)
    public void export(@Valid @RequestBody CaseExportRequest b, HttpServletResponse response) throws IOException {
        exports.export(new Params(b.period(), b.from(), b.to(), b.categoryCode(), b.severity(), b.caseType(), b.status(),
                b.metric()), Boolean.TRUE.equals(b.includePii()), CurrentUser.require(), response);
    }

    /**
     * A failure after CSV bytes were sent: rethrown (no body can follow), so the container aborts the connection and the client
     * sees an incomplete download, never a truncated 200 file (05 review #2).
     */
    @ExceptionHandler(ExportAbortedException.class)
    void aborted(ExportAbortedException ex) {
        throw ex;
    }

    /** 422 {@code ReportProblem}: {@code export_too_large} with the counted rows and the limit. */
    @ExceptionHandler(ExportTooLargeException.class)
    ResponseEntity<ProblemDetail> tooLarge(ExportTooLargeException ex, HttpServletRequest request) {
        ProblemDetail pd = problems.create(ex.problem(), request.getRequestURI());
        ex.userDetail().ifPresent(pd::setDetail);
        pd.setProperty("reason", "export_too_large");
        pd.setProperty("rowCount", ex.rowCount());
        pd.setProperty("maxRows", ex.maxRows());
        return ResponseEntity.status(pd.getStatus()).contentType(MediaType.APPLICATION_PROBLEM_JSON).body(pd);
    }
}
