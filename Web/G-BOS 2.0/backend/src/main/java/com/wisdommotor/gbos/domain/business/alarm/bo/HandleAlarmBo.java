package com.wisdommotor.gbos.domain.business.alarm.bo;

import jakarta.validation.constraints.*;

import com.wisdommotor.gbos.domain.business.alarm.Alarm.Handling;

/** 报警处理输入，租户和操作人只能从登录身份取得。 */
public record HandleAlarmBo(
        @NotNull @PositiveOrZero Long expectedVersion,
        @NotNull Handling target,
        @NotBlank @Size(max = 1000) String reason) {}
