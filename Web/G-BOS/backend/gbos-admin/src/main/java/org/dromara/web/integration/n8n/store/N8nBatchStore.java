package org.dromara.web.integration.n8n.store;
import java.util.List;
import org.dromara.web.integration.n8n.domain.vo.N8nUploadVo;

public interface N8nBatchStore {
    void register(String batchId, String tenantId, Long userId, int count);
    Ownership find(String batchId, String tenantId);
    List<String> list(String tenantId, Long userId);
    Progress progress(String batchId, String tenantId);
    void uploaded(String batchId, String tenantId, N8nUploadVo receipt);
    void phase(String batchId, String tenantId, String phase);
    record Ownership(Long userId, int count) { }
    record Progress(String phase, List<N8nUploadVo> uploads) { }
}
