package com.wisdommotor.gbos.domain.business.support.bo;

import jakarta.validation.constraints.*;

/** 批量删除中的单条版本快照，禁止仅凭ID删除已经变化的数据。 */
public record RecordDeleteBo(@NotBlank String id, @PositiveOrZero long expectedVersion) {}
