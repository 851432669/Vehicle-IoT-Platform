package com.wisdommotor.gbos.domain.business.monitoring.bo;

import jakarta.validation.constraints.*;

/** 个人使用习惯只影响当前用户，刷新间隔设明确的业务上限。 */
public record UserHabitBo(
        @Min(5) @Max(3600) int positionRefresh,
        @Min(5) @Max(3600) int alarmRefresh,
        @Pattern(regexp = "车牌号|自编号") @NotNull String vehicleDisplay,
        @Pattern(regexp = "百度地图|谷歌地图") @NotNull String mapProvider) {}
