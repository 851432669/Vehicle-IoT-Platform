package com.wisdommotor.gbos.domain.business.protocol.bo;

import jakarta.validation.constraints.*;

/** 原始两份工作簿由JSON Base64承载，同源入口沿用现有请求体限额与权限。 */
public record ProtocolWorkbookBo(
    @NotBlank @Size(max=100) String name,
    @NotBlank @Size(max=40) String version,
    @NotNull @Size(min=1,max=5242880) byte[] resolution,
    @NotNull @Size(min=1,max=5242880) byte[] collection) {}
