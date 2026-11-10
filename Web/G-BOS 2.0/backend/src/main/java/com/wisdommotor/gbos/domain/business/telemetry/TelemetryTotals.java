package com.wisdommotor.gbos.domain.business.telemetry;

import java.math.*;
import java.time.Duration;
import java.util.*;

/** 有序遥测的可重算统计；计数器复位和长时间失联不产生负能耗或虚假运行时长。 */
public final class TelemetryTotals {
    public double drivingMinutes, parkingMinutes, drivingAcMinutes, parkingAcMinutes, averageSpeed;
    public double idleFiveMinutes, idleTenMinutes;
    public int idleFiveCount,
            idleTenCount,
            dCount,
            lCount,
            startDCount,
            startLCount,
            speed50Count,
            speed55Count,
            brakeCount,
            pedalCount;
    public BigDecimal mileage = BigDecimal.ZERO,
            consumed = BigDecimal.ZERO,
            charged = BigDecimal.ZERO,
            acEnergy = BigDecimal.ZERO;
    public boolean hasMileage, hasEnergy, hasCharge, hasAcEnergy;

    /** 汇总实际相邻区间，最多连接五分钟间隔；未知累计量保持未知。 */
    public static TelemetryTotals calculate(List<TelemetrySample> input) {
        var totals = new TelemetryTotals();
        var points =
                input.stream()
                        .filter(point -> point.valid() && !point.drift())
                        .sorted(
                                Comparator.comparing(TelemetrySample::recordedAt)
                                        .thenComparing(TelemetrySample::eventKey))
                        .toList();
        double weightedSpeed = 0, minutes = 0, idle = 0;
        for (int i = 0; i < points.size(); i++) {
            var point = points.get(i);
            String gear = String.valueOf(point.signals().getOrDefault("gear", ""));
            if (gear.equals("D")) totals.dCount++;
            if (gear.equals("L")) totals.lCount++;
            if (point.speed() > 50 && point.speed() < 55) totals.speed50Count++;
            if (point.speed() >= 55) totals.speed55Count++;
            if (i == 0) continue;
            var previous = points.get(i - 1);
            double delta =
                    Duration.between(previous.recordedAt(), point.recordedAt()).toMillis()
                            / 60000.0;
            if (delta <= 0) continue;
            if (previous.mileage() != null && point.mileage() != null) {
                totals.hasMileage = true;
                totals.mileage =
                        totals.mileage.add(positiveDifference(previous.mileage(), point.mileage()));
            }
            if (previous.consumedKwh() != null && point.consumedKwh() != null) {
                totals.hasEnergy = true;
                totals.consumed =
                        totals.consumed.add(
                                positiveDifference(previous.consumedKwh(), point.consumedKwh()));
            }
            if (previous.chargedKwh() != null && point.chargedKwh() != null) {
                totals.hasCharge = true;
                totals.charged =
                        totals.charged.add(
                                positiveDifference(previous.chargedKwh(), point.chargedKwh()));
            }
            if (previous.signals().containsKey("acConsumedKwh")
                    && point.signals().containsKey("acConsumedKwh")) {
                totals.hasAcEnergy = true;
                totals.acEnergy =
                        totals.acEnergy.add(
                                positiveDifference(
                                        new BigDecimal(
                                                previous.signals().get("acConsumedKwh").toString()),
                                        new BigDecimal(
                                                point.signals().get("acConsumedKwh").toString())));
            }
            if (delta > 5) {
                totals.idle(idle);
                idle = 0;
                continue;
            }
            if (previous.speed() > 0) totals.drivingMinutes += delta;
            else totals.parkingMinutes += delta;
            if (previous.acOn()) {
                if (previous.speed() > 0) totals.drivingAcMinutes += delta;
                else totals.parkingAcMinutes += delta;
            }
            if (previous.accOn() && previous.speed() == 0) idle += delta;
            else {
                totals.idle(idle);
                idle = 0;
            }
            weightedSpeed += previous.speed() * delta;
            minutes += delta;
            if (previous.speed() == 0 && point.speed() > 0) {
                if (gear.equals("D")) totals.startDCount++;
                if (gear.equals("L")) totals.startLCount++;
            }
            if (on(point, "brake") && !on(previous, "brake")) totals.brakeCount++;
            if (number(point, "acceleratorPedal") > 50
                    && number(previous, "acceleratorPedal") <= 50) totals.pedalCount++;
        }
        totals.idle(idle);
        totals.averageSpeed = minutes == 0 ? 0 : weightedSpeed / minutes;
        return totals;
    }

    /** 计数器减少代表复位，本区间不做负数抵扣。 */
    private static BigDecimal positiveDifference(BigDecimal previous, BigDecimal current) {
        return current.subtract(previous).max(BigDecimal.ZERO);
    }

    /** 将完整怠速段放入五至十分钟或十分钟以上的互斥分组。 */
    private void idle(double minutes) {
        if (minutes >= 10) {
            idleTenCount++;
            idleTenMinutes += minutes;
        } else if (minutes >= 5) {
            idleFiveCount++;
            idleFiveMinutes += minutes;
        }
    }

    /** 离散开关支持布尔和协议标准化的0/1值。 */
    private static boolean on(TelemetrySample point, String key) {
        Object value = point.signals().get(key);
        return Boolean.TRUE.equals(value)
                || value instanceof Number number && number.intValue() != 0;
    }

    /** 缺失踏板值不构造触发沿，真实规则接入应提供标准化字段。 */
    private static double number(TelemetrySample point, String key) {
        Object value = point.signals().get(key);
        return value instanceof Number number ? number.doubleValue() : 0;
    }

    /** 百公里能耗只在里程和能耗均存在且里程为正时计算。 */
    public BigDecimal energyPer100() {
        return !hasMileage || !hasEnergy || mileage.signum() == 0
                ? null
                : consumed.multiply(BigDecimal.valueOf(100))
                        .divide(mileage, 4, RoundingMode.HALF_UP);
    }
}
