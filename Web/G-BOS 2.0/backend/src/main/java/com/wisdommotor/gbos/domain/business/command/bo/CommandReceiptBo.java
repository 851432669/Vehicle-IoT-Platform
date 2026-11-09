package com.wisdommotor.gbos.domain.business.command.bo;

import jakarta.validation.constraints.*;

/** 网关回执携带领取令牌及版本，设备ACK与执行终态分别记录。 */
public record CommandReceiptBo(
        @NotBlank String leaseToken,
        @PositiveOrZero long expectedVersion,
        @NotBlank String state,
        String detail) {}
