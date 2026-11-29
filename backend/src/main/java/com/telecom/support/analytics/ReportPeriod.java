package com.telecom.support.analytics;

import com.telecom.support.common.error.ApiExceptions.BadRequestException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.time.zone.ZoneOffsetTransition;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Period → {@link ReportWindow} (design 05-business backend §3 Period; BUS-01.3, XC-05, BR-05/06). Presets are IST days ending
 * today; {@code CUSTOM} follows 00-overview §3 (inclusive, {@code from ≤ to}, ≤ 366 days, {@code to}-only = {@code to} − 3
 * months, both omitted = the last 3 months). A future {@code to}, or {@code from}/{@code to} with a preset, is 400.
 */
@Component
class ReportPeriod {

    static final Set<String> PERIODS = Set.of("TODAY", "YESTERDAY", "LAST_7_DAYS", "LAST_30_DAYS", "CUSTOM");
    static final int MAX_DAYS = 366;

    private final Clock clock;
    private final ZoneId zone;

    ReportPeriod(Clock clock, @Value("${app.display-time-zone:Asia/Kolkata}") ZoneId zone) {
        this.clock = clock;
        this.zone = zone;
    }

    ZoneId zone() {
        return zone;
    }

    Clock clock() {
        return clock;
    }

    ReportWindow resolve(String period, LocalDate from, LocalDate to, String defaultPeriod) {
        String kind = period == null || period.isBlank() ? defaultPeriod : period.trim();
        if (!PERIODS.contains(kind)) {
            throw new BadRequestException("Unknown report period " + kind,
                    "Period must be TODAY, YESTERDAY, LAST_7_DAYS, LAST_30_DAYS or CUSTOM.");
        }
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, zone);
        if (!"CUSTOM".equals(kind) && (from != null || to != null)) {
            throw new BadRequestException("Report dates with preset " + kind, "Dates can only be given with the CUSTOM period.");
        }
        LocalDate first;
        LocalDate last;
        switch (kind) {
            case "TODAY" -> {
                first = today;
                last = today;
            }
            case "YESTERDAY" -> {
                first = today.minusDays(1);
                last = first;
            }
            case "LAST_7_DAYS" -> {
                first = today.minusDays(6);
                last = today;
            }
            case "LAST_30_DAYS" -> {
                first = today.minusDays(29);
                last = today;
            }
            default -> {
                last = to != null ? to : today;
                first = from != null ? from : last.minusMonths(3);
            }
        }
        if (last.isAfter(today)) {
            throw new BadRequestException("Report to " + last + " after today", "The end date cannot be in the future.");
        }
        if (first.isAfter(last)) {
            throw new BadRequestException("Report from " + first + " after to " + last,
                    "The start date must be on or before the end date.");
        }
        if (ChronoUnit.DAYS.between(first, last) + 1 > MAX_DAYS) {
            throw new BadRequestException("Report range over " + MAX_DAYS + " days", "Choose at most " + MAX_DAYS + " days.");
        }
        Instant start = first.atStartOfDay(zone).toInstant();
        Instant end = last.plusDays(1).atStartOfDay(zone).toInstant();
        ZoneOffsetTransition transition = zone.getRules().nextTransition(start);
        if (transition != null && transition.getInstant().isBefore(end)) {
            // R2: day buckets use one fixed offset; Asia/Kolkata has no transitions
            throw new IllegalStateException("Report zone " + zone + " has an offset transition inside the window");
        }
        Instant asOf = end.isBefore(now) ? end : now;
        int offsetMinutes = zone.getRules().getOffset(start).getTotalSeconds() / 60;
        return new ReportWindow(kind, first, last, start, end, asOf, now, today, !last.isBefore(today), offsetMinutes);
    }
}
