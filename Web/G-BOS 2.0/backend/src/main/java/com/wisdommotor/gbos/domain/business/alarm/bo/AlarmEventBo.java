package com.wisdommotor.gbos.domain.business.alarm.bo;

import jakarta.validation.constraints.*;

import java.time.Instant;

/** 报警/故障事件接入契约，事件键用于去重，恢复与人工处置保持两个维度。 */
public record AlarmEventBo(
        @NotBlank String eventKey,
        @NotBlank String vehicleId,
        @NotNull Instant startedAt,
        Instant endedAt,
        @NotBlank String type,
        @Min(0) @Max(3) int level,
        @PositiveOrZero double speed,
        String description,
        @NotBlank String source,
        String risk,
        String faultCode) {}
