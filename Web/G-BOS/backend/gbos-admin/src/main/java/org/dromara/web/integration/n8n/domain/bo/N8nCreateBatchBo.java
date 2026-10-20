package org.dromara.web.integration.n8n.domain.bo;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public record N8nCreateBatchBo(@Min(1) @Max(150) int count) { }
