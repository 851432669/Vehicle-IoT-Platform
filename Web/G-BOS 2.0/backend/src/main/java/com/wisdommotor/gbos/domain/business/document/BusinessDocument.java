package com.wisdommotor.gbos.domain.business.document;

import java.time.Instant;

/** 可版本化业务表单快照；车辆、业务类型和日期单独建索引，扩展字段保留原始精度。 */
public record BusinessDocument(
        String id,
        String tenantId,
        Long deptId,
        String kind,
        String vehicleId,
        String naturalKey,
        Instant occurredAt,
        long version,
        String valuesJson) {}
