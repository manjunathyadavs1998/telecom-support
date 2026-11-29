package com.telecom.support.analytics;

import com.telecom.support.servicecase.CaseReporting.CaseReportRow;
import com.telecom.support.servicecase.CaseReporting.CategorySeverityCount;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Response schemas of A1–A6 (design 05-business openapi.yaml). */
public final class ReportViews {

    private ReportViews() {}

    public record Completeness(boolean partial, List<String> reasons, LocalDate dataAvailableFrom) {}

    public record ReportMeta(ReportFilters filters, Instant asOf, Instant generatedAt, String timeZone, String scope,
                             Completeness completeness, boolean empty) {}

    public record CaseMetricsSummary(ReportMeta meta, long created, long open, long resolved, long closed, long critical,
                                     long overdue) {}

    public record TrendBucket(LocalDate date, long created, long resolved, long closed, long openAtEnd, boolean partial) {}

    public record CaseTrend(ReportMeta meta, List<TrendBucket> buckets) {}

    public record CaseDistribution(ReportMeta meta, long totalCreated, List<CategorySeverityCount> cells) {}

    /** The {@code ReportCaseRow} schema; customer fields only for {@code reports.export.pii} holders. */
    public record ReportCaseRowView(String reference, String caseType, String channel, String topCategoryName,
                                    String categoryName, String severity, String status, String publicStatus, String teamName,
                                    String assigneeName, Instant createdAt, Instant firstAssignedAt, Instant responseDueAt,
                                    Instant slaDueAt, Instant resolvedAt, Instant closedAt, String closureType, int reopenCount,
                                    Instant updatedAt, boolean overdue, String contactMsisdnMasked, String customerRef,
                                    String customerName) {

        static ReportCaseRowView of(CaseReportRow r) {
            return new ReportCaseRowView(r.reference(), r.caseType(), r.channel(), r.topCategoryName(), r.categoryName(),
                    r.severity(), r.status(), r.publicStatus(), r.teamName(), r.assigneeName(), r.createdAt(),
                    r.firstAssignedAt(), r.responseDueAt(), r.slaDueAt(), r.resolvedAt(), r.closedAt(), r.closureType(),
                    r.reopenCount(), r.updatedAt(), r.overdue(), r.contactMsisdnMasked(), r.customerRef(), r.customerName());
        }
    }

    public record ReportCasePage(List<ReportCaseRowView> items, int page, int size, long totalItems, int totalPages,
                                 ReportFilters filters, Instant generatedAt) {}

    public record CaseHistoryEntry(Instant at, String source, String kind, String outcome, String actorName, String fromValue,
                                   String toValue, Map<String, String> details) {}

    public record ReportCaseHistory(ReportCaseRowView caseRow, List<CaseHistoryEntry> entries) {}
}
