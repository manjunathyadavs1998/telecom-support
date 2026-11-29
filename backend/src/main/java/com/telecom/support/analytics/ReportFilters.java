package com.telecom.support.analytics;

import java.time.LocalDate;
import java.util.List;

/** The {@code ReportFilters} schema: the effective filters of a report response (design 05-business openapi.yaml). */
public record ReportFilters(String period, LocalDate from, LocalDate to, String categoryCode, List<String> severity,
                            String caseType, List<String> status, String metric) {}
