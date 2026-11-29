package com.telecom.support.analytics;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Report settings {@code app.reports.*} (design 05-business backend §3.1 Size, Rate / concurrency). An unset property keeps
 * its default; an invalid value fails startup.
 *
 * @param export CSV export limits
 */
@ConfigurationProperties("app.reports")
public record AnalyticsProperties(Export export) {

    public AnalyticsProperties {
        export = export == null ? new Export(null, null, null) : export;
    }

    /**
     * @param maxRows        more matching rows → 422 {@code export_too_large} (default 50 000, OQ 6)
     * @param perUserPerHour exports per user per rolling hour (default 10)
     * @param maxConcurrent  exports running at once on this instance (default 2)
     */
    public record Export(Integer maxRows, Integer perUserPerHour, Integer maxConcurrent) {
        public Export {
            maxRows = positive(maxRows, 50_000, "max-rows");
            perUserPerHour = positive(perUserPerHour, 10, "per-user-per-hour");
            maxConcurrent = positive(maxConcurrent, 2, "max-concurrent");
        }

        private static int positive(Integer value, int fallback, String name) {
            if (value == null) {
                return fallback;
            }
            if (value < 1) {
                throw new IllegalArgumentException("app.reports.export." + name + " must be at least 1");
            }
            return value;
        }
    }
}
