package com.wisdommotor.gbos.domain.business.telemetry.bo;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

/** 标准化遥测接入：累计计数器与时刻必须来自上游，数据来源显式区分模拟与设备。 */
public record TelemetrySampleBo(
        @NotBlank String eventKey,
        @NotBlank String vehicleId,
        @NotNull Instant recordedAt,
        @DecimalMin("-180") @DecimalMax("180") double longitude,
        @DecimalMin("-90") @DecimalMax("90") double latitude,
        @PositiveOrZero double speed,
        @DecimalMin("0") @DecimalMax("100") Double soc,
        @PositiveOrZero BigDecimal mileage,
        @PositiveOrZero BigDecimal consumedKwh,
        @PositiveOrZero BigDecimal chargedKwh,
        boolean accOn,
        boolean acOn,
        Double setTemperature,
        Double cabinTemperature,
        boolean valid,
        boolean drift,
        @NotBlank String source,
        Map<String, Object> signals) {}
