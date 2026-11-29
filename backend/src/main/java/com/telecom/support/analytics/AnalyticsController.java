package com.telecom.support.analytics;

import com.telecom.support.analytics.AnalyticsService.Params;
import com.telecom.support.analytics.ReportViews.CaseDistribution;
import com.telecom.support.analytics.ReportViews.CaseMetricsSummary;
import com.telecom.support.analytics.ReportViews.CaseTrend;
import com.telecom.support.identity.CurrentUser;
import com.telecom.support.servicecase.CaseReporting.ReportCategory;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Case analytics A1–A4 (design 05-business backend §5; BUS-01, BUS-02). {@code analytics.read}; the scope (QUEUE or
 * ORGANISATION) comes from the principal in {@link AnalyticsService}. Aggregates only (BUS-02.3).
 */
@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {

    static final String ANALYTICS_READ = "hasAuthority(T(com.telecom.support.identity.Permissions).ANALYTICS_READ)";

    private final AnalyticsService analytics;

    AnalyticsController(AnalyticsService analytics) {
        this.analytics = analytics;
    }

    /** A1 (R1). */
    @GetMapping("/case-summary")
    @PreAuthorize(ANALYTICS_READ)
    public CaseMetricsSummary summary(@RequestParam(required = false) String period,
                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                      @RequestParam(required = false) String categoryCode,
                                      @RequestParam(required = false) List<String> severity,
                                      @RequestParam(required = false) String caseType) {
        return analytics.summary(new Params(period, from, to, categoryCode, severity, caseType), CurrentUser.require());
    }

    /** A2 (R2). */
    @GetMapping("/case-trend")
    @PreAuthorize(ANALYTICS_READ)
    public CaseTrend trend(@RequestParam(required = false) String period,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                           @RequestParam(required = false) String categoryCode,
                           @RequestParam(required = false) List<String> severity,
                           @RequestParam(required = false) String caseType) {
        return analytics.trend(new Params(period, from, to, categoryCode, severity, caseType), CurrentUser.require());
    }

    /** A3 (R3). */
    @GetMapping("/case-distribution")
    @PreAuthorize(ANALYTICS_READ)
    public CaseDistribution distribution(@RequestParam(required = false) String period,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                         @RequestParam(required = false) String categoryCode,
                                         @RequestParam(required = false) List<String> severity,
                                         @RequestParam(required = false) String caseType) {
        return analytics.distribution(new Params(period, from, to, categoryCode, severity, caseType), CurrentUser.require());
    }

    /** A4: active categories (both audiences), top levels with their children. */
    @GetMapping("/case-categories")
    @PreAuthorize(ANALYTICS_READ)
    public List<ReportCategory> categories() {
        return analytics.categories();
    }
}
