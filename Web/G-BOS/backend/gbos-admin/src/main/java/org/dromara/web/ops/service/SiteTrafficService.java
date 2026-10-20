package org.dromara.web.ops.service;

import org.dromara.web.ops.domain.SiteMetrics;
import org.springframework.stereotype.Service;
import java.time.Instant;

@Service
public class SiteTrafficService {
    private final Instant started = Instant.now();
    private long requests, bytes, statuses2xx, statuses4xx, statuses5xx, elapsedNanos, frontendRequests;
    public synchronized void recordFrontend(int status, long responseBytes, long nanos) {
        frontendRequests++; record(status, responseBytes, nanos);
    }
    public synchronized void record(int status, long responseBytes, long nanos) {
        requests++;
        bytes += Math.max(0, responseBytes);
        elapsedNanos += Math.max(0, nanos);
        if (status >= 200 && status < 300) statuses2xx++;
        if (status >= 400 && status < 500) statuses4xx++;
        if (status >= 500) statuses5xx++;
    }
    public synchronized SiteMetrics snapshot() {
        Instant now = Instant.now();
        return new SiteMetrics("gbos", started.toString(), now.toString(), requests, bytes,
            statuses2xx, statuses4xx, statuses5xx,
            requests == 0 ? 0 : Math.round(elapsedNanos / 1_000_000.0 / requests * 100) / 100.0,
            Math.max(0, now.getEpochSecond() - started.getEpochSecond()), frontendRequests, requests - frontendRequests);
    }
}
