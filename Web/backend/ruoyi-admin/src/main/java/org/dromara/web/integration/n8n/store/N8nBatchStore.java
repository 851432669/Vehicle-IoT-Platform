package org.dromara.web.integration.n8n.store;

public interface N8nBatchStore {
    void register(String batchId, String tenantId, Long userId, int count);
    Ownership find(String batchId, String tenantId);
    record Ownership(Long userId, int count) { }
}
