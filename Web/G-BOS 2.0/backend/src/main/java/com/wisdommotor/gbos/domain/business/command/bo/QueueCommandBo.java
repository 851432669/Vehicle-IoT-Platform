package com.wisdommotor.gbos.domain.business.command.bo;

import jakarta.validation.constraints.*;

import java.util.*;

/** 每次用户确认产生一个幂等键，重复请求不会重复控制设备。 */
public record QueueCommandBo(
        @NotBlank @Size(max = 96) String requestKey,
        @NotEmpty @Size(max = 200) List<String> vehicleIds,
        @NotBlank String type,
        @NotNull Map<String, Object> payload) {}
