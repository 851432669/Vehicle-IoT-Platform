package com.wisdommotor.gbos.domain.business.monitoring.bo;

import jakarta.validation.constraints.*;

/** 收藏与个人分组仅影响当前用户，不更改车辆组织归属。 */
public record VehiclePreferenceBo(boolean favorite, @NotNull @Size(max = 64) String group) {}
