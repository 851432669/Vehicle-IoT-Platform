package com.wisdommotor.gbos.domain.business.protocol.bo;

import jakarta.validation.constraints.*;

import java.time.Instant;

/** 标准CAN帧接入契约；私有设备协议在网关转换，不把不明二进制文件当成已解析数据。 */
public record CanFrameBo(
        @NotBlank String eventKey,
        @NotBlank String vehicleId,
        @NotBlank String protocolId,
        @NotNull Instant recordedAt,
        @NotBlank String canId,
        boolean extended,
        @NotBlank
                @Size(max = 128)
                @Pattern(regexp = "([0-9a-fA-F]{2}){1,64}", message = "报文须为1至64字节连续十六进制")
                String dataHex,
        @NotBlank String source) {}
