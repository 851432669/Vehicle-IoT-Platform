package org.dromara.web.integration.n8n.domain.vo;

public record N8nStatusVo(boolean enabled, boolean tenantConfigured,
                         boolean executionEnabled, boolean ingestReachable,
                         boolean n8nReachable, int maxFiles, int maxZipBytes, long ownershipTtlSeconds) { }
