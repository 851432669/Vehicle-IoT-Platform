package com.wisdommotor.gbos.domain.business.telemetry;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.math.BigDecimal;
import java.time.Instant;

/** 标准化遥测输入；协议适配器负责原帧转换，质量标志随点保留。 */
public record TelemetryPoint(
        String eventId,
        Instant occurredAt,
        Instant receivedAt,
        BigDecimal speedKph,
        BigDecimal latitude,
        BigDecimal longitude,
        String coordinateSystem,
        boolean valid,
        boolean drift) {
    /** 标识与双时间戳不可缺失；无效定位可标无效，但有效定位不能越界。 */
    public TelemetryPoint {
        if (eventId == null || eventId.isBlank() || occurredAt == null || receivedAt == null)
            throw new BusinessFault("SAMPLE_IDENTITY_REQUIRED", "样本标识和双时间戳不能为空");
        if (speedKph != null && speedKph.signum() < 0)
            throw new BusinessFault("SPEED_INVALID", "速度不能为负");
        if (valid
                && (latitude == null
                        || longitude == null
                        || coordinateSystem == null
                        || coordinateSystem.isBlank()
                        || latitude.abs().compareTo(new BigDecimal("90")) > 0
                        || longitude.abs().compareTo(new BigDecimal("180")) > 0))
            throw new BusinessFault("INVALID_COORDINATE_SYSTEM", "有效定位必须有合法坐标和明确坐标系");
    }
}
