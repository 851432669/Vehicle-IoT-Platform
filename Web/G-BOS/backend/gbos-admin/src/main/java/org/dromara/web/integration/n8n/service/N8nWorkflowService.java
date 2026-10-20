package org.dromara.web.integration.n8n.service;

import org.dromara.web.integration.n8n.domain.vo.*;
import org.springframework.web.multipart.MultipartFile;

public interface N8nWorkflowService {
    N8nStatusVo status();
    java.util.List<N8nBatchViewVo> list();
    N8nBatchViewVo batch(String batchId);
    N8nBatchVo create(int count);
    N8nUploadVo upload(String batchId, int index, MultipartFile file);
    N8nBatchVo start(String batchId, boolean confirmExternalEffects);
}
