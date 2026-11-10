package com.wisdommotor.gbos.domain.business.fleet.bo;

import jakarta.validation.constraints.*;

/** 终端编辑必须携带读取时版本，不接受客户端改变租户和组织。 */
public record UpdateTerminalBo(
        @NotNull @PositiveOrZero Long expectedVersion,
        @NotBlank @Size(max = 64) String terminalNo,
        @NotBlank @Size(max = 64) String protocolType) {}
