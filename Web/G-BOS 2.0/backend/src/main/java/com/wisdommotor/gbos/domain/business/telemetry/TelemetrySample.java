package com.wisdommotor.gbos.domain.business.telemetry;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

/** 入库遥测事实，保留源标识和幂等事件键，不能由列表查询临时生成。 */
public record TelemetrySample(
        String eventKey,
        String vehicleId,
        Instant recordedAt,
        double longitude,
        double latitude,
        double speed,
        Double soc,
        BigDecimal mileage,
        BigDecimal consumedKwh,
        BigDecimal chargedKwh,
        boolean accOn,
        boolean acOn,
        Double setTemperature,
        Double cabinTemperature,
        boolean valid,
        boolean drift,
        String source,
        Map<String, Object> signals) {}
