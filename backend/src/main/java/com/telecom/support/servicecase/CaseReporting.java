package com.telecom.support.servicecase;

import com.telecom.support.common.error.ApiExceptions.BadRequestException;
import com.telecom.support.common.error.ApiExceptions.NotFoundException;
import com.telecom.support.customer.AccountLookup;
import com.telecom.support.customer.AccountLookup.CaseCustomer;
import com.telecom.support.identity.UserDirectory;
import com.telecom.support.servicecase.AgentCaseQueryService.CaseActivity;
import com.telecom.support.servicecase.CaseReportRepository.Row;
import com.telecom.support.servicecase.CaseReportRepository.Sort;
import com.telecom.support.servicecase.CustomerCaseService.PublicCaseStatus;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;

/**
 * Public reporting API of the case module for {@code analytics} (design 05-business backend §6.1; BUS-01..03). All SQL stays in
 * {@link CaseReportRepository}. Rows carry names; customer contexts are added only when asked ({@code includePii}).
 */
@Service
public class CaseReporting {

    /** Scope (§3): the whole organisation, or the 04 queue scope S of one agent. */
    public record ReportScope(boolean organisation, long userId, Long teamId) {
        public static ReportScope ofOrganisation() {
            return new ReportScope(true, 0, null);
        }

        public static ReportScope queue(long userId, Long teamId) {
            return new ReportScope(false, userId, teamId);
        }
    }

    /**
     * A resolved report query: window {@code [from, to)} UTC, as-of instant, filters already validated. {@code categoryIds} null =
     * no category filter; empty lists = no filter.
     */
    public record CaseReportQuery(Instant from, Instant to, Instant asOf, List<Long> categoryIds, List<String> severities,
                                  String caseType, List<String> statuses, String metric) {}

    /** M1–M6 (§3). */
    public record CaseMetrics(long created, long resolved, long closed, long open, long critical, long overdue) {}

    /** R2 per-day counts and the backlog at the window start. */
    public record DailyCaseCounts(Map<LocalDate, Long> created, Map<LocalDate, Long> resolved,
                                  Map<LocalDate, Long> closed, long backlogAtStart) {}

    /** R3 one cell (codes and counts only, BUS-02.3). */
    public record CategorySeverityCount(String categoryCode, String categoryName, String topCategoryCode,
                                        String topCategoryName, String severity, long created, long openNow) {}

    /** A4 / R3 category tree. */
    public record ReportCategory(String code, String name, List<ReportSubcategory> children) {}

    public record ReportSubcategory(String code, String name) {}

    /** R6 report row; {@code customerRef}/{@code customerName}/{@code accountRef}/{@code contactMsisdn} only with PII. */
    public record CaseReportRow(long id, String reference, String caseType, String channel, String topCategoryName,
                                String categoryName, String severity, String status, String publicStatus,
                                String teamName, String assigneeName, Instant createdAt, Instant firstAssignedAt,
                                Instant responseDueAt, Instant slaDueAt, Instant resolvedAt, Instant closedAt,
                                String closureType, int reopenCount, Instant updatedAt, boolean overdue,
                                String contactMsisdnMasked, String customerRef, String customerName, String accountRef,
                                String contactMsisdn) {}

    /** R7 activity part of the history (NOTE rows never, BR-04); ASSIGNED values as names. */
    public record CaseActivityEntry(Instant at, String type, String actorName, String fromValue, String toValue) {}

    public static final int MAX_PAGE_SIZE = 100;

    private final CaseReportRepository reports;
    private final CaseActivityRepository activity;
    private final CaseTimelineAssembler timelines;
    private final UserDirectory users;
    private final AccountLookup accounts;

    CaseReporting(CaseReportRepository reports, CaseActivityRepository activity, CaseTimelineAssembler timelines,
                  UserDirectory users, AccountLookup accounts) {
        this.reports = reports;
        this.activity = activity;
        this.timelines = timelines;
        this.users = users;
        this.accounts = accounts;
    }

    /** Ids for a category filter code (itself + children); 400 for an unknown code (§3 filters). */
    public List<Long> categoryIds(String code) {
        List<Long> ids = reports.categoryIds(code);
        if (ids.isEmpty()) {
            throw new BadRequestException("Unknown report category " + code, "Choose a category from the list.");
        }
        return ids;
    }

    public CaseMetrics summary(CaseReportQuery q, ReportScope scope) {
        return reports.summary(q, scope);
    }

    public DailyCaseCounts trend(CaseReportQuery q, ReportScope scope, int offsetMinutes) {
        return new DailyCaseCounts(reports.perDay("created_at", "CREATED", q, scope, offsetMinutes),
                reports.perDay("resolved_at", "RESOLVED", q, scope, offsetMinutes),
                reports.perDay("closed_at", "CLOSED", q, scope, offsetMinutes),
                reports.backlogAt(q.from(), q, scope));
    }

    public Optional<Instant> firstCreatedAt(CaseReportQuery q, ReportScope scope) {
        return reports.firstCreatedAt(q, scope);
    }

    /**
     * R3: every active leaf category (of the category filter, if any) × severity, zeros included, A4 order; then the inactive
     * categories that still have cases in W (OQ 16).
     */
    public List<CategorySeverityCount> distribution(CaseReportQuery q, ReportScope scope, List<String> severities) {
        Map<String, long[]> counts = new LinkedHashMap<>();
        java.util.Set<Long> counted = new java.util.LinkedHashSet<>();
        for (Map<String, Object> r : reports.distribution(q, scope)) {
            long categoryId = ((Number) r.get("category_id")).longValue();
            counted.add(categoryId);
            counts.put(categoryId + "|" + r.get("severity"),
                    new long[] {((Number) r.get("created")).longValue(), ((Number) r.get("open_now")).longValue()});
        }
        // A4 order: each top level, then its children; a top level without children is its own leaf
        Map<Long, Map<String, Object>> tops = new LinkedHashMap<>();
        Map<Long, List<Map<String, Object>>> children = new LinkedHashMap<>();
        for (Map<String, Object> c : reports.categories()) {
            Object parent = c.get("parent_id");
            if (parent == null) {
                tops.put(((Number) c.get("id")).longValue(), c);
            } else {
                children.computeIfAbsent(((Number) parent).longValue(), k -> new ArrayList<>()).add(c);
            }
        }
        List<CategorySeverityCount> cells = new ArrayList<>();
        for (Map.Entry<Long, Map<String, Object>> t : tops.entrySet()) {
            Map<String, Object> top = t.getValue();
            List<Map<String, Object>> leaves = children.getOrDefault(t.getKey(), List.of(top));
            for (Map<String, Object> c : leaves) {
                long id = ((Number) c.get("id")).longValue();
                if (q.categoryIds() != null && !q.categoryIds().contains(id)) {
                    continue;
                }
                counted.remove(id);
                for (String severity : severities) {
                    long[] n = counts.getOrDefault(id + "|" + severity, new long[] {0, 0});
                    cells.add(new CategorySeverityCount((String) c.get("code"), (String) c.get("name"),
                            (String) top.get("code"), (String) top.get("name"), severity, n[0], n[1]));
                }
            }
        }
        // Cases of inactive categories (or under an inactive top level) still count under their code (OQ 16), so the
        // cell total always equals the M1 tile
        for (Map<String, Object> c : reports.categoriesByIds(counted)) {
            long id = ((Number) c.get("id")).longValue();
            for (String severity : severities) {
                long[] n = counts.getOrDefault(id + "|" + severity, new long[] {0, 0});
                cells.add(new CategorySeverityCount((String) c.get("code"), (String) c.get("name"),
                        (String) c.get("top_code"), (String) c.get("top_name"), severity, n[0], n[1]));
            }
        }
        return cells;
    }

    /** A4: active categories, both audiences, top levels with their children. */
    public List<ReportCategory> categories() {
        Map<Long, ReportCategory> tops = new LinkedHashMap<>();
        for (Map<String, Object> c : reports.categories()) {
            Object parent = c.get("parent_id");
            if (parent == null) {
                tops.put(((Number) c.get("id")).longValue(),
                        new ReportCategory((String) c.get("code"), (String) c.get("name"), new ArrayList<>()));
            } else {
                ReportCategory top = tops.get(((Number) parent).longValue());
                if (top != null) {
                    top.children().add(new ReportSubcategory((String) c.get("code"), (String) c.get("name")));
                }
            }
        }
        return tops.values().stream().map(t -> new ReportCategory(t.code(), t.name(), List.copyOf(t.children()))).toList();
    }

    /** R5/R6 count (organisation scope). */
    public long count(CaseReportQuery q) {
        return reports.countRows(q, ReportScope.ofOrganisation());
    }

    /** R6 page; sort must be whitelisted (400 otherwise). */
    public List<CaseReportRow> search(CaseReportQuery q, String sort, int page, int size, boolean includePii, Instant now) {
        Sort order = sort == null ? Sort.CREATED_AT_DESC : Sort.of(sort).orElseThrow(() -> new BadRequestException(
                "Unsupported report sort " + sort, "Sort must be createdAt, updatedAt, slaDueAt, resolvedAt, closedAt or severity, asc or desc."));
        return enrich(reports.page(q, ReportScope.ofOrganisation(), order, page, size), includePii, now);
    }

    /** §3.1: keyset export page, enriched like the list. */
    public List<CaseReportRow> exportPage(CaseReportQuery q, long afterId, int limit, boolean includePii, Instant now) {
        return enrich(reports.exportPage(q, ReportScope.ofOrganisation(), afterId, limit), includePii, now);
    }

    /** R7: the case row and its activity (no NOTE rows); 404 for an unknown reference. */
    public CaseReportRow row(String reference, boolean includePii, Instant now) {
        Row row = reports.byReference(reference)
                .orElseThrow(() -> new NotFoundException("Case " + reference + " not found"));
        return enrich(List.of(row), includePii, now).get(0);
    }

    public List<CaseActivityEntry> activity(long caseId) {
        List<CaseActivity> entries = timelines.assemble(activity.findTimeline(caseId, true));
        return entries.stream()
                .filter(e -> !"NOTE".equals(e.type()))
                .map(e -> new CaseActivityEntry(e.at(), e.type(), e.actorName(), e.oldValue(), e.newValue()))
                .toList();
    }

    /** Display names of users (e.g. audit actors in R7), so {@code analytics} needs no {@code UserDirectory}. */
    public Map<Long, String> userNames(java.util.Collection<Long> userIds) {
        return users.displayNames(userIds);
    }

    private List<CaseReportRow> enrich(List<Row> rows, boolean includePii, Instant now) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Long, String> userNames = users.displayNames(rows.stream().map(Row::assignedUserId).toList());
        Map<Long, String> teamNames = users.teamNames(rows.stream().map(Row::assignedTeamId).toList());
        Map<Long, Instant> firstAssigned = reports.firstAssigned(rows.stream().map(Row::id).toList());
        Map<Long, CaseCustomer> customers = includePii ? accounts.caseContexts(rows.stream().map(Row::accountId).toList()) : Map.of();
        return rows.stream().map(r -> {
            CaseCustomer c = customers.get(r.accountId());
            boolean overdue = r.slaDueAt() != null && r.slaDueAt().isBefore(now)
                    && !"RESOLVED".equals(r.status()) && !"CLOSED".equals(r.status());
            return new CaseReportRow(r.id(), r.reference(), r.caseType(), r.channel(), r.topCategoryName(), r.categoryName(),
                    r.severity(), r.status(), PublicCaseStatus.of(r.status()).name(),
                    r.assignedTeamId() == null ? null : teamNames.get(r.assignedTeamId()),
                    r.assignedUserId() == null ? null : userNames.get(r.assignedUserId()), r.createdAt(),
                    firstAssigned.get(r.id()), r.responseDueAt(), r.slaDueAt(), r.resolvedAt(), r.closedAt(), r.closureType(),
                    r.reopenCount(), r.updatedAt(), overdue, OutboundCaseQueryService.mask(r.contactMsisdn()),
                    c == null ? null : c.customerRef(), c == null ? null : c.customerName(), c == null ? null : c.accountRef(),
                    includePii ? r.contactMsisdn() : null);
        }).toList();
    }
}
