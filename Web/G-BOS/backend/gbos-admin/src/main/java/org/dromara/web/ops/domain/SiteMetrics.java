package org.dromara.web.ops.domain;

/** Strict aggregate-only contract. Never add URLs, identities or business data. */
public record SiteMetrics(String siteId, String sampleStartedAt, String collectedAt,
                          long requests, long responseBytes, long statuses2xx,
                          long statuses4xx, long statuses5xx, double meanLatencyMs,
                          long uptimeSeconds, long frontendRequests, long apiRequests) { }
