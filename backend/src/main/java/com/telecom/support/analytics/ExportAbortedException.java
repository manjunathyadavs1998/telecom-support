package com.telecom.support.analytics;

/**
 * A case export failed after CSV bytes were sent (design 05-business backend §3.1 Audit; 05 review #2). {@link ReportController}
 * rethrows it so the container aborts the connection instead of finishing a truncated file with status 200.
 */
class ExportAbortedException extends RuntimeException {

    ExportAbortedException(Throwable cause) {
        super("Case export aborted after the response was committed", cause);
    }
}
