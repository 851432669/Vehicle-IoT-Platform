package com.wisdommotor.gbos.domain.business.fleet.bo;

import jakarta.validation.constraints.*;

/** 编辑必须携带读取时版本，不接受客户端改变租户和组织。 */
public record UpdateVehicleBo(
        @NotNull @PositiveOrZero Long expectedVersion,
        @Size(max = 64) String vin,
        @NotBlank @Size(max = 64) String plateNo,
        @NotBlank @Size(max = 32) String energyType) {}
