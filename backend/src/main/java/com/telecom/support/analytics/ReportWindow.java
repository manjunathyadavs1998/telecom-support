package com.telecom.support.analytics;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A resolved report period (design 05-business backend §3 Period): inclusive IST dates, the UTC half-open window
 * {@code [start, end)}, the as-of instant {@code min(end, now)}, whether it contains today, and the zone offset used to bucket
 * days (R2).
 */
record ReportWindow(String period, LocalDate from, LocalDate to, Instant start, Instant end, Instant asOf, Instant now,
                    LocalDate today, boolean includesToday, int offsetMinutes) {}
