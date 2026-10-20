package org.dromara.web.ops.domain;
import jakarta.validation.constraints.*;
/** Development frontend collector sample; no identity, URL, header or body fields. */
public record TrafficSample(@Min(100) @Max(599) int status,
                            @PositiveOrZero @Max(52428800) long responseBytes,
                            @PositiveOrZero @Max(60000000000L) long elapsedNanos) { }
