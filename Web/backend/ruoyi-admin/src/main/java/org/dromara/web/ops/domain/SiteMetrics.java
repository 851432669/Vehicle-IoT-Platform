package org.dromara.web.ops.domain;

/** Total console's whitelist DTO: excludes business fields and raw response relay. */
public record SiteMetrics(String siteId, String sampleStartedAt, String collectedAt,
                          long requests, long responseBytes, long statuses2xx,
                          long statuses4xx, long statuses5xx, double meanLatencyMs,
                          long uptimeSeconds, long frontendRequests, long apiRequests) { }
