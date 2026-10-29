package org.dromara.gbos2.domain.vo;
import org.dromara.gbos2.domain.Alarm;
import java.time.Instant;
/** 报警响应不暴露租户及内部组织授权信息。 */
public record AlarmVo(String id, String vehicleId, String eventState, Alarm.Handling handleState,
                      long version, Instant startedAt, Instant endedAt) {
    /** 从领域对象映射白名单字段。 */
    public static AlarmVo from(Alarm a) { return new AlarmVo(a.id(),a.vehicleId(),a.eventState(),a.handleState(),a.version(),a.startedAt(),a.endedAt()); }
}
