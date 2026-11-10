package com.wisdommotor.gbos.domain.business.support.bo;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

import java.util.Map;

/** 表单提交契约：版本用于CAS，字段由各领域服务解释，不能指定租户或资源归属。 */
public record RecordChangeBo(
        @com.fasterxml.jackson.annotation.JsonProperty(required = true) @PositiveOrZero
                long expectedVersion,
        @NotNull Map<String, Object> values) {}
