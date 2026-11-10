package com.wisdommotor.gbos.domain.business.fleet.bo;

import jakarta.validation.constraints.*;

/** 终端号唯一范围采用当前租户；真实协议由适配器解释。 */
public record CreateTerminalBo(
        @NotBlank @Size(max = 64) String terminalNo,
        @NotBlank @Size(max = 64) String protocolType) {}
