package org.dromara.web.integration.n8n.store;

import lombok.RequiredArgsConstructor;
import org.dromara.common.core.exception.ServiceException;
import org.dromara.common.redis.utils.RedisUtils;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class RedisN8nBatchStore implements N8nBatchStore {
    private final N8nProperties properties;

    @Override
    public void register(String batchId, String tenantId, Long userId, int count) {
        try {
            RedisUtils.setCacheObject(key(batchId, tenantId), new Ownership(userId, count), properties.getOwnershipTtl());
        } catch (RuntimeException e) {
            throw new ServiceException("n8n 批次归属缓存不可用，未提交工作流", 503);
        }
    }

    @Override
    public Ownership find(String batchId, String tenantId) {
        try {
            return RedisUtils.getCacheObject(key(batchId, tenantId));
        } catch (RuntimeException e) {
            throw new ServiceException("n8n 批次归属缓存不可用", 503);
        }
    }

    private String key(String batchId, String tenantId) {
        return "integration:n8n:legacy:batch:" + tenantId + ":" + batchId;
    }
}
