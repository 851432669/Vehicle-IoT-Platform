package org.dromara.gbos2.domain.bo;
import jakarta.validation.constraints.*;
/** 合成或真实来源由后续接入元数据记录；本输入不允许指定租户与组织。 */
public record CreateVehicleBo(@NotBlank @Size(max=64) String vin,@NotBlank @Size(max=64) String plateNo,
                             @NotBlank @Size(max=32) String energyType) {}
