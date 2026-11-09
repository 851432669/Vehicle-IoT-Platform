package com.wisdommotor.gbos.service.business.alarm;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetryPoint;

import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

/** GB-036：连续超速检测，缺测、无效点和不连续采样中断持续时间。 */
@Service
public class OverspeedDetector {
    public record Episode(
            Instant startsAt, Instant lastObservedAt, boolean ended, String ruleVersion) {}

    /** 输入必须按时间严格递增且已经去重；规则版本与事件证据同时返回。 */
    public List<Episode> evaluate(
            List<TelemetryPoint> points,
            BigDecimal limit,
            Duration duration,
            Duration maxGap,
            String ruleVersion) {
        if (limit == null
                || limit.signum() < 0
                || duration == null
                || duration.isNegative()
                || maxGap == null
                || maxGap.isNegative()
                || maxGap.isZero()
                || ruleVersion == null
                || ruleVersion.isBlank())
            throw new BusinessFault("RULE_CONFIG_INVALID", "规则阈值、版本和时间参数无效");
        List<Episode> results = new ArrayList<>();
        Instant start = null, last = null, previous = null;
        for (var point : points) {
            Instant now = point.occurredAt();
            if (previous != null && !now.isAfter(previous))
                throw new BusinessFault("SAMPLE_ORDER_INVALID", "规则输入必须按时间严格递增");
            boolean gap = previous != null && Duration.between(previous, now).compareTo(maxGap) > 0;
            boolean speeding =
                    point.valid()
                            && !point.drift()
                            && point.speedKph() != null
                            && point.speedKph().compareTo(limit) > 0;
            boolean recovered =
                    point.valid()
                            && !point.drift()
                            && point.speedKph() != null
                            && point.speedKph().compareTo(limit) <= 0;
            if (gap || !speeding) {
                add(results, start, last, duration, !gap && recovered, ruleVersion);
                start = null;
                last = null;
            }
            if (speeding) {
                if (start == null) start = now;
                last = now;
            }
            previous = now;
        }
        add(results, start, last, duration, false, ruleVersion);
        return List.copyOf(results);
    }

    /** 缺测中断只标观测段结束未知，不伪造恢复时间。 */
    private void add(
            List<Episode> out,
            Instant start,
            Instant last,
            Duration minimum,
            boolean ended,
            String version) {
        if (start != null && last != null && Duration.between(start, last).compareTo(minimum) >= 0)
            out.add(new Episode(start, last, ended, version));
    }
}
