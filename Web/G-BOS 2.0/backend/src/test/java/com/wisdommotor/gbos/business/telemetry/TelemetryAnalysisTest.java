package com.wisdommotor.gbos.business.telemetry;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.telemetry.ChargingSession;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetryPoint;
import com.wisdommotor.gbos.service.business.alarm.OverspeedDetector;
import com.wisdommotor.gbos.service.business.telemetry.TrackAnalyzer;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.*;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

/** 合成数据验证缺测边界、乱序、去重、超速与充电修订。 */
@Tag("dev")
class TelemetryAnalysisTest {
    /** 产生合法、明确坐标系的合成点。 */
    private TelemetryPoint point(String id, long seconds, int speed) {
        return new TelemetryPoint(
                id,
                Instant.EPOCH.plusSeconds(seconds),
                Instant.EPOCH.plusSeconds(seconds + 1),
                BigDecimal.valueOf(speed),
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                "WGS84",
                true,
                false);
    }

    /** 乱序点排序、重复点去重，长缺口不累计停车。 */
    @Test
    void trackGapAndDuplicates() {
        var p = point("a", 0, 0);
        var result =
                new TrackAnalyzer()
                        .analyze(
                                List.of(
                                        point("d", 110, 0),
                                        point("b", 10, 0),
                                        p,
                                        p,
                                        point("c", 100, 0)),
                                true,
                                true,
                                BigDecimal.ZERO,
                                Duration.ofSeconds(5),
                                Duration.ofSeconds(20));
        assertEquals(1, result.duplicateCount());
        assertEquals(2, result.parking().size());
        assertEquals(10, result.parking().getFirst().durationSeconds());
        assertThrows(
                BusinessFault.class,
                () ->
                        new TrackAnalyzer()
                                .analyze(
                                        List.of(p, point("a", 0, 1)),
                                        true,
                                        true,
                                        BigDecimal.ZERO,
                                        Duration.ZERO,
                                        Duration.ofSeconds(10)));
    }

    /** 连续超速触发，长缺口中断，正常速度恢复结束。 */
    @Test
    void overspeedContinuity() {
        var r =
                new OverspeedDetector()
                        .evaluate(
                                List.of(
                                        point("a", 0, 90),
                                        point("b", 10, 90),
                                        point("c", 100, 90),
                                        point("d", 110, 90),
                                        point("e", 115, 40)),
                                BigDecimal.valueOf(80),
                                Duration.ofSeconds(10),
                                Duration.ofSeconds(20),
                                "r1");
        assertEquals(2, r.size());
        assertFalse(r.getFirst().ended());
        assertTrue(r.getLast().ended());
        assertThrows(
                BusinessFault.class,
                () ->
                        new OverspeedDetector()
                                .evaluate(
                                        List.of(point("a", 10, 90), point("b", 0, 90)),
                                        BigDecimal.TEN,
                                        Duration.ZERO,
                                        Duration.ofSeconds(20),
                                        "r1"));
    }

    /** 无效坐标拒绝，不能显示成真实位置。 */
    @Test
    void invalidCoordinate() {
        assertThrows(
                BusinessFault.class,
                () ->
                        new TelemetryPoint(
                                "a",
                                Instant.EPOCH,
                                Instant.EPOCH,
                                BigDecimal.ZERO,
                                BigDecimal.valueOf(91),
                                BigDecimal.ZERO,
                                "WGS84",
                                true,
                                false));
    }

    /** 中断后的补传修订版本递增，旧版本不能覆盖。 */
    @Test
    void chargeRevision() {
        var c = new ChargingSession(Instant.EPOCH);
        assertNull(c.energyKwh());
        c.interrupt();
        assertNull(c.endedAt());
        c.resolve(Instant.EPOCH.plusSeconds(100), BigDecimal.TEN, 1);
        assertEquals(ChargingSession.State.REVISED, c.state());
        assertEquals(2, c.revision());
        assertThrows(
                BusinessFault.class,
                () -> c.resolve(Instant.EPOCH.plusSeconds(200), BigDecimal.TEN, 1));
    }
}
