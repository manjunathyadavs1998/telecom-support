package com.telecom.support.analytics;

import com.telecom.support.analytics.ReportFilterValidator.Resolved;
import com.telecom.support.analytics.ReportViews.CaseDistribution;
import com.telecom.support.analytics.ReportViews.CaseMetricsSummary;
import com.telecom.support.analytics.ReportViews.CaseTrend;
import com.telecom.support.analytics.ReportViews.Completeness;
import com.telecom.support.analytics.ReportViews.ReportMeta;
import com.telecom.support.analytics.ReportViews.TrendBucket;
import com.telecom.support.identity.CurrentUser;
import com.telecom.support.identity.Permissions;
import com.telecom.support.servicecase.CaseReporting;
import com.telecom.support.servicecase.CaseReporting.CaseMetrics;
import com.telecom.support.servicecase.CaseReporting.CaseReportQuery;
import com.telecom.support.servicecase.CaseReporting.CategorySeverityCount;
import com.telecom.support.servicecase.CaseReporting.DailyCaseCounts;
import com.telecom.support.servicecase.CaseReporting.ReportCategory;
import com.telecom.support.servicecase.CaseReporting.ReportScope;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Case analytics A1–A4 (design 05-business backend R1–R4, §4; BUS-01, BUS-02). Scope comes from the principal only (BR-10):
 * {@code QUEUE} (04 scope S) for {@code case.read.queue} holders without {@code case.assign.any}, else {@code ORGANISATION}.
 * Each response runs in one read-only REPEATABLE READ transaction, so its statements read one snapshot.
 */
@Service
class AnalyticsService {

    static final String DEFAULT_PERIOD = "LAST_7_DAYS";

    private final CaseReporting reporting;
    private final ReportPeriod periods;
    private final ReportFilterValidator filters;

    AnalyticsService(CaseReporting reporting, ReportPeriod periods, ReportFilterValidator filters) {
        this.reporting = reporting;
        this.periods = periods;
        this.filters = filters;
    }

    /** The A1–A3 query parameters. */
    record Params(String period, LocalDate from, LocalDate to, String categoryCode, List<String> severity, String caseType) {}

    private record Context(ReportWindow window, Resolved resolved, ReportScope scope, String scopeName) {
        CaseReportQuery query() {
            return resolved.query();
        }
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CaseMetricsSummary summary(Params p, CurrentUser actor) {
        Context c = context(p, actor);
        CaseMetrics m = reporting.summary(c.query(), c.scope());
        boolean empty = m.created() + m.resolved() + m.closed() + m.open() == 0;
        return new CaseMetricsSummary(meta(c, empty), m.created(), m.open(), m.resolved(), m.closed(), m.critical(),
                m.overdue());
    }

    /** R2: one bucket per IST day, zero-filled; openAtEnd = B + Σ(created − resolved). */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CaseTrend trend(Params p, CurrentUser actor) {
        Context c = context(p, actor);
        ReportWindow w = c.window();
        DailyCaseCounts d = reporting.trend(c.query(), c.scope(), w.offsetMinutes());
        List<TrendBucket> buckets = new ArrayList<>();
        long open = d.backlogAtStart();
        long total = open;
        for (LocalDate day = w.from(); !day.isAfter(w.to()); day = day.plusDays(1)) {
            long created = d.created().getOrDefault(day, 0L);
            long resolved = d.resolved().getOrDefault(day, 0L);
            long closed = d.closed().getOrDefault(day, 0L);
            open += created - resolved;
            total += created + resolved + closed;
            buckets.add(new TrendBucket(day, created, resolved, closed, open, day.equals(w.today())));
        }
        return new CaseTrend(meta(c, total == 0), buckets);
    }

    /** R3: created per leaf category × severity, zeros included, plus open now; codes and counts only. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CaseDistribution distribution(Params p, CurrentUser actor) {
        Context c = context(p, actor);
        List<String> severities = c.query().severities().isEmpty() ? ReportFilterValidator.SEVERITIES : c.query().severities();
        List<CategorySeverityCount> cells = reporting.distribution(c.query(), c.scope(), severities);
        long total = cells.stream().mapToLong(CategorySeverityCount::created).sum();
        return new CaseDistribution(meta(c, total == 0), total, cells);
    }

    public List<ReportCategory> categories() {
        return reporting.categories();
    }

    private Context context(Params p, CurrentUser actor) {
        ReportWindow w = periods.resolve(p.period(), p.from(), p.to(), DEFAULT_PERIOD);
        Resolved r = filters.resolve(w, p.categoryCode(), p.severity(), p.caseType(), List.of(), null);
        boolean queue = actor.has(Permissions.CASE_READ_QUEUE) && !actor.has(Permissions.CASE_ASSIGN_ANY);
        ReportScope scope = queue ? ReportScope.queue(actor.id(), actor.teamId()) : ReportScope.ofOrganisation();
        return new Context(w, r, scope, queue ? "QUEUE" : "ORGANISATION");
    }

    /** R4 completeness and the common meta (BUS-01.4, BUS-02.4). */
    private ReportMeta meta(Context c, boolean empty) {
        ReportWindow w = c.window();
        List<String> reasons = new ArrayList<>();
        if (w.includesToday()) {
            reasons.add("CURRENT_DAY_IN_PROGRESS");
        }
        Optional<Instant> first = reporting.firstCreatedAt(c.query(), c.scope());
        LocalDate availableFrom = first.map(f -> LocalDate.ofInstant(f, periods.zone())).orElse(null);
        if (first.isPresent() && w.start().isBefore(first.get())) {
            reasons.add("BEFORE_FIRST_CASE");
        }
        return new ReportMeta(c.resolved().echo(), w.asOf(), w.now(), periods.zone().getId(), c.scopeName(),
                new Completeness(!reasons.isEmpty(), List.copyOf(reasons), availableFrom), empty);
    }
}
