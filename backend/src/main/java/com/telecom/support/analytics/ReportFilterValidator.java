package com.telecom.support.analytics;

import com.telecom.support.common.error.ApiExceptions.BadRequestException;
import com.telecom.support.servicecase.CaseReporting;
import com.telecom.support.servicecase.CaseReporting.CaseReportQuery;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * Filter values → {@link CaseReportQuery} (design 05-business backend §3 Filters, §6): enum values, the category code (top level =
 * itself + children; unknown → 400), and on A5/A7 the status list and drill-down metric.
 */
@Component
class ReportFilterValidator {

    static final List<String> SEVERITIES = List.of("LOW", "MEDIUM", "HIGH", "CRITICAL");
    static final Set<String> CASE_TYPES = Set.of("REQUEST", "COMPLAINT");
    static final Set<String> STATUSES = Set.of("CREATED", "ASSIGNED", "IN_PROGRESS", "PENDING_CUSTOMER", "PENDING_EXTERNAL",
            "RESOLVED", "CLOSED", "REOPENED");
    static final Set<String> METRICS = Set.of("CREATED", "RESOLVED", "CLOSED", "OPEN", "CRITICAL", "OVERDUE");

    private final CaseReporting reporting;

    ReportFilterValidator(CaseReporting reporting) {
        this.reporting = reporting;
    }

    /** The validated query plus the effective filters echoed in the response. */
    record Resolved(CaseReportQuery query, ReportFilters echo) {}

    Resolved resolve(ReportWindow w, String categoryCode, List<String> severity, String caseType, List<String> status,
                     String metric) {
        List<String> severities = distinct(severity, Set.copyOf(SEVERITIES), "severity",
                "Severity must be LOW, MEDIUM, HIGH or CRITICAL.");
        List<String> statuses = distinct(status, STATUSES, "status", "Choose a valid case status.");
        String type = blankToNull(caseType);
        if (type != null && !CASE_TYPES.contains(type)) {
            throw new BadRequestException("Unknown report case type " + type, "Case type must be REQUEST or COMPLAINT.");
        }
        String m = blankToNull(metric);
        if (m != null && !METRICS.contains(m)) {
            throw new BadRequestException("Unknown report metric " + m,
                    "Metric must be CREATED, RESOLVED, CLOSED, OPEN, CRITICAL or OVERDUE.");
        }
        String code = blankToNull(categoryCode);
        if (code != null && code.length() > 32) {
            throw new BadRequestException("Report category code too long", "Choose a category from the list.");
        }
        List<Long> categoryIds = code == null ? null : reporting.categoryIds(code);
        CaseReportQuery query = new CaseReportQuery(w.start(), w.end(), w.asOf(), categoryIds, severities, type, statuses, m);
        return new Resolved(query, new ReportFilters(w.period(), w.from(), w.to(), code, severities, type, statuses, m));
    }

    private static List<String> distinct(List<String> values, Set<String> allowed, String name, String userDetail) {
        if (values == null) {
            return List.of();
        }
        List<String> out = values.stream().filter(v -> v != null && !v.isBlank()).map(String::trim).distinct().toList();
        for (String v : out) {
            if (!allowed.contains(v)) {
                throw new BadRequestException("Unknown report " + name + " " + v, userDetail);
            }
        }
        return out;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
