package com.wisdommotor.gbos.domain.business.alarm.vo;

import com.wisdommotor.gbos.domain.business.alarm.Alarm;
import com.wisdommotor.gbos.domain.business.alarm.AlarmRow;

import java.time.Instant;

/** 报警响应不暴露租户及内部组织授权信息，车牌仅用于列表展示。 */
public record AlarmVo(
        String id,
        String vehicleId,
        String plateNo,
        String eventState,
        Alarm.Handling handleState,
        long version,
        Instant startedAt,
        Instant endedAt) {
    /** 从读取模型映射白名单字段。 */
    public static AlarmVo from(AlarmRow row) {
        return new AlarmVo(
                row.id(),
                row.vehicleId(),
                row.plateNo(),
                row.eventState(),
                row.handleState(),
                row.version(),
                row.startedAt(),
                row.endedAt());
    }
}
