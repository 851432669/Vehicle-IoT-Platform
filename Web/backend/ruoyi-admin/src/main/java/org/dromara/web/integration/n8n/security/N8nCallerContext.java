package org.dromara.web.integration.n8n.security;

public interface N8nCallerContext {
    Caller current();
    record Caller(String tenantId, Long userId, boolean platformAdmin) { }
}
