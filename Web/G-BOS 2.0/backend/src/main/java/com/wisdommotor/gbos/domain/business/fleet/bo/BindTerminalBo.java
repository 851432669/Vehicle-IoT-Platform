package com.wisdommotor.gbos.domain.business.fleet.bo;

import jakarta.validation.constraints.*;

import java.time.Instant;

/** 明确绑定起点，禁止通过客户端参数扩大授权范围。 */
public record BindTerminalBo(
        @NotBlank String vehicleId, @NotBlank String terminalId, @NotNull Instant startsAt) {}
