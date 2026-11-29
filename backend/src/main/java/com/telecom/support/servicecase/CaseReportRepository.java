package com.telecom.support.servicecase;

import com.telecom.support.servicecase.CaseReporting.CaseReportQuery;
import com.telecom.support.servicecase.CaseReporting.ReportScope;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * All reporting SQL over {@code cases} / {@code case_activity} (design 05-business backend §3 M1–M6, R1–R7, §3.1). Every WHERE is
 * built from the fixed fragments below with named parameters; the ORDER BY comes from the {@link Sort} whitelist. Times are UTC
 * {@code DATETIME(6)} read as {@code LocalDateTime} (PR #17).
 */
@Repository
class CaseReportRepository {

    /** M1–M6 predicates (§3 table); {@code :S}, {@code :E}, {@code :A} are the window and the as-of instant. */
    static final Map<String, String> METRIC = Map.of(
            "CREATED", "c.created_at >= :S AND c.created_at < :E",
            "RESOLVED", "c.status IN ('RESOLVED', 'CLOSED') AND c.resolved_at >= :S AND c.resolved_at < :E",
            "CLOSED", "c.closed_at >= :S AND c.closed_at < :E",
            "OPEN", "(c.resolved_at IS NULL OR c.resolved_at >= :A) AND c.created_at < :A",
            "CRITICAL", "(c.resolved_at IS NULL OR c.resolved_at >= :A) AND c.created_at < :A AND c.severity = 'CRITICAL'",
            "OVERDUE", "(c.resolved_at IS NULL OR c.resolved_at >= :A) AND c.created_at < :A AND c.sla_due_at < :A");

    private static final String OPEN_AT_A = "((c.resolved_at IS NULL OR c.resolved_at >= :A) AND c.created_at < :A)";

    /** R6 sort whitelist; ties break on id in the same direction. */
    enum Sort {
        CREATED_AT_DESC("createdAt,desc", "c.created_at DESC, c.id DESC"),
        CREATED_AT_ASC("createdAt,asc", "c.created_at ASC, c.id ASC"),
        UPDATED_AT_DESC("updatedAt,desc", "c.updated_at DESC, c.id DESC"),
        UPDATED_AT_ASC("updatedAt,asc", "c.updated_at ASC, c.id ASC"),
        SLA_DUE_AT_DESC("slaDueAt,desc", "c.sla_due_at DESC, c.id DESC"),
        SLA_DUE_AT_ASC("slaDueAt,asc", "c.sla_due_at ASC, c.id ASC"),
        RESOLVED_AT_DESC("resolvedAt,desc", "c.resolved_at DESC, c.id DESC"),
        RESOLVED_AT_ASC("resolvedAt,asc", "c.resolved_at ASC, c.id ASC"),
        CLOSED_AT_DESC("closedAt,desc", "c.closed_at DESC, c.id DESC"),
        CLOSED_AT_ASC("closedAt,asc", "c.closed_at ASC, c.id ASC"),
        SEVERITY_DESC("severity,desc", "FIELD(c.severity, 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL') DESC, c.id DESC"),
        SEVERITY_ASC("severity,asc", "FIELD(c.severity, 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL') ASC, c.id ASC");

        final String param;
        final String sql;

        Sort(String param, String sql) {
            this.param = param;
            this.sql = sql;
        }

        static Optional<Sort> of(String param) {
            for (Sort sort : values()) {
                if (sort.param.equals(param)) {
                    return Optional.of(sort);
                }
            }
            return Optional.empty();
        }
    }

    /** One report row before names (R6). */
    record Row(long id, String reference, long accountId, String caseType, String channel, String topCategoryName,
               String categoryName, String severity, String status, Long assignedTeamId, Long assignedUserId,
               String contactMsisdn, Instant createdAt, Instant responseDueAt, Instant slaDueAt, Instant resolvedAt,
               Instant closedAt, String closureType, int reopenCount, Instant updatedAt) {}

    private static final String ROW_COLUMNS = """
            SELECT c.id, c.reference, c.account_id, c.case_type, c.channel, c.severity, c.status, c.assigned_team_id,
                   c.assigned_user_id, c.contact_msisdn, c.created_at, c.response_due_at, c.sla_due_at, c.resolved_at,
                   c.closed_at, c.closure_type, c.reopen_count, c.updated_at,
                   COALESCE(pc.name, cat.name) AS top_name, cat.name AS leaf_name
            FROM cases c
            JOIN categories cat ON cat.id = c.category_id
            LEFT JOIN categories pc ON pc.id = cat.parent_id
            """;

    private final NamedParameterJdbcTemplate jdbc;

    CaseReportRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Category ids of a code: itself plus, for a top level, its children (as 04 R2); empty for an unknown code. */
    List<Long> categoryIds(String code) {
        return jdbc.queryForList("""
                SELECT c.id FROM categories c LEFT JOIN categories p ON p.id = c.parent_id
                WHERE c.code = :code OR p.code = :code
                """, Map.of("code", code), Long.class);
    }

    /**
     * R1 (erratum 05-E1): M1 by a range on {@code created_at} in W ({@code ix_cases_report}); M4–M6 in one statement over the
     * backlog at A ({@code ix_cases_backlog}: {@code resolved_at IS NULL OR resolved_at >= :A}); M2 and M3 separately.
     */
    CaseReporting.CaseMetrics summary(CaseReportQuery q, ReportScope scope) {
        Map<String, Object> p = new HashMap<>();
        String where = filters(q, scope, p, false);
        long created = count("SELECT COUNT(*) FROM cases c WHERE " + METRIC.get("CREATED") + " AND " + where, p);
        Map<String, Object> row = jdbc.queryForMap("""
                SELECT COUNT(*) AS open_count,
                       COALESCE(SUM(c.severity = 'CRITICAL'), 0) AS critical,
                       COALESCE(SUM(c.sla_due_at < :A), 0) AS overdue
                FROM cases c
                WHERE %s AND %s
                """.formatted(OPEN_AT_A, where), p);
        long resolved = count("SELECT COUNT(*) FROM cases c WHERE " + METRIC.get("RESOLVED") + " AND " + where, p);
        long closed = count("SELECT COUNT(*) FROM cases c WHERE " + METRIC.get("CLOSED") + " AND " + where, p);
        return new CaseReporting.CaseMetrics(created, resolved, closed, num(row.get("open_count")), num(row.get("critical")),
                num(row.get("overdue")));
    }

    /** R2: per IST day (offset minutes) counts of created / resolved / closed in W. */
    Map<LocalDate, Long> perDay(String column, String metric, CaseReportQuery q, ReportScope scope, int offsetMinutes) {
        Map<String, Object> p = new HashMap<>();
        String where = filters(q, scope, p, false);
        p.put("off", offsetMinutes);
        String sql = """
                SELECT DATE(DATE_ADD(c.%s, INTERVAL :off MINUTE)) AS d, COUNT(*) AS n
                FROM cases c
                WHERE %s AND %s
                GROUP BY d
                """.formatted(column, METRIC.get(metric), where);
        Map<LocalDate, Long> out = new LinkedHashMap<>();
        jdbc.query(sql, p, rs -> {
            out.put(rs.getObject("d", LocalDate.class), rs.getLong("n"));
        });
        return out;
    }

    /** R2 baseline B: the backlog at S. */
    long backlogAt(Instant at, CaseReportQuery q, ReportScope scope) {
        Map<String, Object> p = new HashMap<>();
        String where = filters(q, scope, p, false);
        p.put("B", QueueRepository.utc(at));
        return count("SELECT COUNT(*) FROM cases c WHERE c.created_at < :B AND (c.resolved_at IS NULL OR c.resolved_at >= :B) AND "
                + where, p);
    }

    /** R4: the first creation time in scope (and filters), or empty when there is no case. */
    Optional<Instant> firstCreatedAt(CaseReportQuery q, ReportScope scope) {
        Map<String, Object> p = new HashMap<>();
        String where = filters(q, scope, p, false);
        List<Instant> out = jdbc.query("SELECT MIN(c.created_at) AS m FROM cases c WHERE " + where, p,
                (rs, i) -> QueueRepository.instant(rs, "m"));
        return out.isEmpty() ? Optional.empty() : Optional.ofNullable(out.get(0));
    }

    /** R3: M1 grouped by leaf category × severity, with how many of those are open now. */
    List<Map<String, Object>> distribution(CaseReportQuery q, ReportScope scope) {
        Map<String, Object> p = new HashMap<>();
        String where = filters(q, scope, p, false);
        return jdbc.queryForList("""
                SELECT c.category_id, c.severity, COUNT(*) AS created,
                       COALESCE(SUM(c.status NOT IN ('RESOLVED', 'CLOSED')), 0) AS open_now
                FROM cases c
                WHERE %s AND %s
                GROUP BY c.category_id, c.severity
                """.formatted(METRIC.get("CREATED"), where), p);
    }

    /** Active categories (both audiences), top levels first, by sort order (A4 / R3 order). */
    List<Map<String, Object>> categories() {
        return jdbc.queryForList("""
                SELECT c.id, c.code, c.name, c.parent_id
                FROM categories c
                LEFT JOIN categories p ON p.id = c.parent_id
                WHERE c.active = TRUE AND (c.parent_id IS NULL OR p.active = TRUE)
                ORDER BY c.parent_id IS NOT NULL, c.sort_order, c.code
                """, Map.of());
    }

    /** Code / name and top level of any categories (incl. inactive ones still on cases; 05 OQ 16). */
    List<Map<String, Object>> categoriesByIds(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return List.of();
        }
        return jdbc.queryForList("""
                SELECT c.id, c.code, c.name, COALESCE(p.code, c.code) AS top_code, COALESCE(p.name, c.name) AS top_name
                FROM categories c
                LEFT JOIN categories p ON p.id = c.parent_id
                WHERE c.id IN (:ids)
                ORDER BY COALESCE(p.sort_order, c.sort_order), c.parent_id IS NOT NULL, c.sort_order, c.code
                """, Map.of("ids", ids));
    }

    /** R5/R6: the A5 count (metric, or M1 when none). */
    long countRows(CaseReportQuery q, ReportScope scope) {
        Map<String, Object> p = new HashMap<>();
        return count("SELECT COUNT(*) FROM cases c WHERE " + filters(q, scope, p, true), p);
    }

    List<Row> page(CaseReportQuery q, ReportScope scope, Sort sort, int page, int size) {
        Map<String, Object> p = new HashMap<>();
        String where = filters(q, scope, p, true);
        p.put("limit", size);
        p.put("offset", (long) page * size);
        return jdbc.query(ROW_COLUMNS + "WHERE " + where + "\nORDER BY " + sort.sql + "\nLIMIT :limit OFFSET :offset", p,
                CaseReportRepository::mapRow);
    }

    /** §3.1: keyset page for the export ({@code id > afterId ORDER BY id}). */
    List<Row> exportPage(CaseReportQuery q, ReportScope scope, long afterId, int limit) {
        Map<String, Object> p = new HashMap<>();
        String where = filters(q, scope, p, true);
        p.put("afterId", afterId);
        p.put("limit", limit);
        return jdbc.query(ROW_COLUMNS + "WHERE c.id > :afterId AND " + where + "\nORDER BY c.id\nLIMIT :limit", p,
                CaseReportRepository::mapRow);
    }

    Optional<Row> byReference(String reference) {
        return jdbc.query(ROW_COLUMNS + "WHERE c.reference = :reference", Map.of("reference", reference),
                CaseReportRepository::mapRow).stream().findFirst();
    }

    /** R6 firstAssignedAt: MIN ASSIGNED activity per case, one query per page. */
    Map<Long, Instant> firstAssigned(Collection<Long> caseIds) {
        Map<Long, Instant> out = new HashMap<>();
        if (caseIds.isEmpty()) {
            return out;
        }
        jdbc.query("""
                SELECT case_id, MIN(created_at) AS first_at FROM case_activity
                WHERE activity_type = 'ASSIGNED' AND case_id IN (:ids)
                GROUP BY case_id
                """, Map.of("ids", caseIds), rs -> {
            out.put(rs.getLong("case_id"), QueueRepository.instant(rs, "first_at"));
        });
        return out;
    }

    /**
     * Fixed fragments for scope + filters (§3). With {@code rowFilters} (A5/A7) also {@code status[]} and the metric predicate
     * (default M1); the analytics statements add their own metric predicate.
     */
    private String filters(CaseReportQuery q, ReportScope scope, Map<String, Object> p, boolean rowFilters) {
        StringBuilder sql = new StringBuilder(OutboundScope.SQL);
        p.put("scopeAll", scope.organisation());
        p.put("scopeUser", scope.userId());
        p.put("scopeTeam", scope.teamId());
        p.put("S", QueueRepository.utc(q.from()));
        p.put("E", QueueRepository.utc(q.to()));
        p.put("A", QueueRepository.utc(q.asOf()));
        if (q.categoryIds() != null) {
            sql.append(" AND c.category_id IN (:categoryIds)");
            p.put("categoryIds", q.categoryIds().isEmpty() ? List.of(-1L) : q.categoryIds());
        }
        if (!q.severities().isEmpty()) {
            sql.append(" AND c.severity IN (:severities)");
            p.put("severities", q.severities());
        }
        if (q.caseType() != null) {
            sql.append(" AND c.case_type = :caseType");
            p.put("caseType", q.caseType());
        }
        if (rowFilters) {
            if (!q.statuses().isEmpty()) {
                sql.append(" AND c.status IN (:statuses)");
                p.put("statuses", q.statuses());
            }
            sql.append(" AND ").append(METRIC.get(q.metric() == null ? "CREATED" : q.metric()));
        }
        return sql.toString();
    }

    private long count(String sql, Map<String, Object> p) {
        Long n = jdbc.queryForObject(sql, p, Long.class);
        return n == null ? 0 : n;
    }

    private static long num(Object value) {
        return value == null ? 0 : ((Number) value).longValue();
    }

    private static Row mapRow(ResultSet rs, int i) throws SQLException {
        return new Row(rs.getLong("id"), rs.getString("reference"), rs.getLong("account_id"), rs.getString("case_type"),
                rs.getString("channel"), rs.getString("top_name"), rs.getString("leaf_name"), rs.getString("severity"),
                rs.getString("status"), rs.getObject("assigned_team_id", Long.class),
                rs.getObject("assigned_user_id", Long.class), rs.getString("contact_msisdn"),
                QueueRepository.instant(rs, "created_at"), QueueRepository.instant(rs, "response_due_at"),
                QueueRepository.instant(rs, "sla_due_at"), QueueRepository.instant(rs, "resolved_at"),
                QueueRepository.instant(rs, "closed_at"), rs.getString("closure_type"), rs.getInt("reopen_count"),
                QueueRepository.instant(rs, "updated_at"));
    }
}
