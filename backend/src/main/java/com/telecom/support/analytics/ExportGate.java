package com.telecom.support.analytics;

import com.telecom.support.common.error.ApiExceptions.TooManyRequestsException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Export rate and concurrency limits (design 05-business backend §3.1 Rate / concurrency): at most
 * {@code app.reports.export.per-user-per-hour} exports per user in a rolling hour and {@code max-concurrent} running on this
 * instance; otherwise 429 with {@code Retry-After}. In memory, per instance (until slice 06, as 03 OQ 15).
 */
@Component
@EnableConfigurationProperties(AnalyticsProperties.class)
class ExportGate {

    static final Duration WINDOW = Duration.ofHours(1);

    private final Map<Long, Deque<Instant>> starts = new ConcurrentHashMap<>();
    private final Semaphore running;
    private final int perUserPerHour;
    private final Clock clock;

    ExportGate(AnalyticsProperties properties, Clock clock) {
        this.running = new Semaphore(properties.export().maxConcurrent());
        this.perUserPerHour = properties.export().perUserPerHour();
        this.clock = clock;
    }

    /** A running export; {@link #close()} frees its slot, {@link #refund()} also gives back its hourly start. */
    interface Permit extends AutoCloseable {
        @Override
        void close();

        /** The export was refused (422 too large): it does not count against the hourly limit (05 review). */
        void refund();
    }

    Permit acquire(long userId) {
        Instant now = clock.instant();
        Deque<Instant> mine = starts.computeIfAbsent(userId, id -> new ArrayDeque<>());
        synchronized (mine) {
            while (!mine.isEmpty() && !mine.peekFirst().isAfter(now.minus(WINDOW))) {
                mine.pollFirst();
            }
            if (mine.size() >= perUserPerHour) {
                long retry = Duration.between(now, mine.peekFirst().plus(WINDOW)).toSeconds() + 1;
                throw new TooManyRequestsException("Export rate limit for user " + userId, retry);
            }
            if (!running.tryAcquire()) {
                throw new TooManyRequestsException("Export concurrency limit reached", 30);
            }
            mine.addLast(now);
        }
        return new Permit() {
            private boolean closed;

            @Override
            public synchronized void close() {
                if (!closed) {
                    closed = true;
                    running.release();
                }
            }

            @Override
            public void refund() {
                synchronized (mine) {
                    mine.removeLastOccurrence(now);
                }
            }
        };
    }
}
