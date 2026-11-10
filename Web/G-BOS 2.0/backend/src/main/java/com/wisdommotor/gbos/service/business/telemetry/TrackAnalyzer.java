package com.wisdommotor.gbos.service.business.telemetry;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetryPoint;

import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

/** GB-004：稳定排序、事件去重、显式质量过滤及停车分段。 */
@Service
public class TrackAnalyzer {
    public record Parking(Instant start, Instant end, long durationSeconds) {}

    public record TrackResult(
            List<TelemetryPoint> points,
            List<Parking> parking,
            int duplicateCount,
            int filteredCount) {}

    /** 同eventId载荷冲突不静默取第一条；缺测段不得无限外推停车时长。 */
    public TrackResult analyze(
            List<TelemetryPoint> input,
            boolean filterInvalid,
            boolean filterDrift,
            BigDecimal stopSpeed,
            Duration minParking,
            Duration maxGap) {
        if (input == null
                || stopSpeed == null
                || stopSpeed.signum() < 0
                || minParking == null
                || minParking.isNegative()
                || maxGap == null
                || maxGap.isNegative()
                || maxGap.isZero())
            throw new BusinessFault("TRACK_CONFIG_INVALID", "轨迹分析阈值必须明确且有效");
        Map<String, TelemetryPoint> unique = new LinkedHashMap<>();
        int duplicates = 0;
        for (TelemetryPoint p : input) {
            TelemetryPoint old = unique.putIfAbsent(p.eventId(), p);
            if (old != null && !old.equals(p))
                throw new BusinessFault("SAMPLE_ID_CONFLICT", "同事件标识出现不同数据");
            if (old != null) duplicates++;
        }
        var ordered =
                unique.values().stream()
                        .sorted(
                                Comparator.comparing(TelemetryPoint::occurredAt)
                                        .thenComparing(TelemetryPoint::eventId))
                        .toList();
        var points =
                ordered.stream()
                        .filter(p -> !filterInvalid || p.valid())
                        .filter(p -> !filterDrift || !p.drift())
                        .toList();
        List<Parking> parking = new ArrayList<>();
        TelemetryPoint first = null, last = null;
        // 质量过滤只影响展示；停车计算仍需看到被过滤点，防止跨无效点合并区间。
        for (TelemetryPoint point : ordered) {
            boolean gap =
                    last != null
                            && Duration.between(last.occurredAt(), point.occurredAt())
                                            .compareTo(maxGap)
                                    > 0;
            boolean stopped =
                    point.valid()
                            && !point.drift()
                            && point.speedKph() != null
                            && point.speedKph().compareTo(stopSpeed) <= 0;
            if (gap || !stopped) {
                append(parking, first, last, minParking);
                first = null;
            }
            if (stopped && first == null) first = point;
            last = stopped ? point : null;
        }
        append(parking, first, last, minParking);
        return new TrackResult(
                List.copyOf(points),
                List.copyOf(parking),
                duplicates,
                ordered.size() - points.size());
    }

    /** 只计算有证据覆盖的停车段，不补齐到查询结束。 */
    private void append(
            List<Parking> output, TelemetryPoint first, TelemetryPoint last, Duration minimum) {
        if (first == null || last == null) return;
        Duration duration = Duration.between(first.occurredAt(), last.occurredAt());
        if (duration.compareTo(minimum) >= 0)
            output.add(new Parking(first.occurredAt(), last.occurredAt(), duration.toSeconds()));
    }
}
