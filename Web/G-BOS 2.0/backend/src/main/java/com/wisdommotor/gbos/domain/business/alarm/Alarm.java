package com.wisdommotor.gbos.domain.business.alarm;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.time.Instant;

/** 报警事实与人工处置使用独立状态，恢复不自动结案。 */
public record Alarm(
        String id,
        String tenantId,
        Long deptId,
        String vehicleId,
        String eventState,
        Handling handleState,
        long version,
        Instant startedAt,
        Instant endedAt) {
    public enum Handling {
        UNPROCESSED,
        PROCESSING,
        HANDLED,
        IGNORED,
        FALSE_POSITIVE
    }

    /** 校验设计图中的处置转移；所有处置保留理由。 */
    public void validateHandling(Handling target, String reason) {
        if (target == null || reason == null || reason.isBlank())
            throw new BusinessFault("HANDLE_REASON_REQUIRED", "处理状态和原因不能为空");
        boolean allowed =
                handleState == Handling.UNPROCESSED
                                && (target == Handling.PROCESSING
                                        || target == Handling.IGNORED
                                        || target == Handling.FALSE_POSITIVE)
                        || handleState == Handling.PROCESSING && target == Handling.HANDLED;
        if (!allowed) throw new BusinessFault("ALARM_TRANSITION_INVALID", "不允许当前报警处理状态转移");
    }
}
