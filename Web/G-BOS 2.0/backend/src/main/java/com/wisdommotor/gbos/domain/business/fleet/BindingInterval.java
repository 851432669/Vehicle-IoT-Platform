package com.wisdommotor.gbos.domain.business.fleet;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.time.Instant;

/** GB-031/CX-009：半开绑定区间，支持设备更换的相邻边界。 */
public record BindingInterval(Instant start, Instant end) {
    /** 起点必须存在，终点为空表示当前有效。 */
    public BindingInterval {
        if (start == null || end != null && !end.isAfter(start))
            throw new BusinessFault("INVALID_BINDING_INTERVAL", "绑定时间范围无效");
    }

    /** 判断重叠，结束时刻恰好等于下次开始不冲突。 */
    public boolean overlaps(BindingInterval other) {
        return (end == null || other.start.isBefore(end))
                && (other.end == null || start.isBefore(other.end));
    }
}
