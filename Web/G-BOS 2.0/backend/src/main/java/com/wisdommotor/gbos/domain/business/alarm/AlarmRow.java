package com.wisdommotor.gbos.domain.business.alarm;

import java.time.Instant;

/** 报警读取模型；车辆车牌仅用于展示，不改变报警聚合的写入规则。 */
public record AlarmRow(
        String id,
        String tenantId,
        Long deptId,
        String vehicleId,
        String eventState,
        Alarm.Handling handleState,
        long version,
        Instant startedAt,
        Instant endedAt,
        String plateNo) {
    /** 转换回报警聚合以复用状态转移校验。 */
    public Alarm toAlarm() {
        return new Alarm(
                id,
                tenantId,
                deptId,
                vehicleId,
                eventState,
                handleState,
                version,
                startedAt,
                endedAt);
    }
}
