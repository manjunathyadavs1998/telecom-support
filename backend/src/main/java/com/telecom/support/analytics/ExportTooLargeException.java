package com.telecom.support.analytics;

import com.telecom.support.common.error.ApiExceptions.ApiException;
import com.telecom.support.common.error.ProblemDetailFactory.Problem;

/**
 * 422 {@code ReportProblem} reason {@code export_too_large} (design 05-business backend §3.1 Size); {@link ReportController}
 * adds {@code reason}, {@code rowCount} and {@code maxRows}.
 */
class ExportTooLargeException extends ApiException {

    private final long rowCount;
    private final int maxRows;

    ExportTooLargeException(long rowCount, int maxRows) {
        super(Problem.BUSINESS_RULE, "Export of " + rowCount + " rows over " + maxRows,
                "This export has " + rowCount + " rows; the limit is " + maxRows + ". Narrow the filters and try again.");
        this.rowCount = rowCount;
        this.maxRows = maxRows;
    }

    long rowCount() {
        return rowCount;
    }

    int maxRows() {
        return maxRows;
    }
}
