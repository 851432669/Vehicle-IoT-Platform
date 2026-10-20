package org.dromara.web.integration.n8n.domain.vo;

import java.util.List;

/** Local upload receipts only. Submitted does not mean analysis or email completed. */
public record N8nBatchViewVo(String batchId, int count, String status, List<N8nUploadVo> uploads) { }
