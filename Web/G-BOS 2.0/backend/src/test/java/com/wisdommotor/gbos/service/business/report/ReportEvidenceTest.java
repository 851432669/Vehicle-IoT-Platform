package com.wisdommotor.gbos.service.business.report;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Tag;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@Tag("dev")
class ReportEvidenceTest {
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");

    @Test
    void exactLevelKeepsRawCodesAndExcludesHigherAndShorterEvents() {
        var from = Instant.parse("2026-11-24T10:30:00Z");
        var result = ReportDeepDiveHelper.buildFaultReport(List.of(
                fault("a", 3, 10, "00011", from),
                fault("b", 3, 9, "01116", from),
                fault("c", 4, 7200, "01116", from)),
                Map.of("v1", Map.of()), 0, 3, 10, "2026-11-24", "2026-11-26");
        var summary = (Map<?, ?>) result.get("summary");
        assertEquals(1, summary.get("totalCount"));
        assertEquals(3, summary.get("rawCount"));
        var row = (Map<?, ?>) ((List<?>) result.get("details")).getFirst();
        assertEquals("00011", row.get("rawCode"));
    }

    @Test
    void fleetEfficiencyDistinguishesZeroEnergyFromMissingAndSmallDistance() {
        var day = LocalDate.of(2026, 10, 15);
        var lowMileage = ops(0.4, true, 2.0);
        var zeroEnergy = ops(40, true, 0.0);
        var missingEnergy = ops(32, false, 0);
        var result = ReportDeepDiveHelper.buildFleetOpsReport(Map.of("v1", Map.of()),
                Map.of("v1", Map.of(day, lowMileage, day.plusDays(1), zeroEnergy, day.plusDays(2), missingEnergy)),
                day, day.plusDays(3));
        var daily = (List<?>) result.get("dailySeries");
        assertEquals("LOW_MILEAGE", ((Map<?, ?>) daily.get(0)).get("ec100kmOmitReason"));
        assertEquals(0.0, ((Map<?, ?>) daily.get(1)).get("ec100km"));
        assertEquals("INCOMPLETE_ENERGY", ((Map<?, ?>) daily.get(2)).get("ec100kmOmitReason"));
        assertNull(((Map<?, ?>) daily.get(2)).get("ec100km"));
        assertEquals("OFFLINE", ((Map<?, ?>) daily.get(3)).get("ec100kmOmitReason"));
        assertNull(((Map<?, ?>) result.get("kpis")).get("energyPer100Km"));
    }

    @Test
    void regenOnlyReadsSelectedDaysAndDoesNotInventThePlatformBaseline() {
        var day = LocalDate.of(2026, 10, 15);
        var through = day.plusDays(2);
        var range = QueryWindow.from(Map.of("from", day.toString(), "to", through.toString()));
        var dates = OriginalEnergyPhysicsService.selectedDates(through + "," + day, range);
        assertEquals(List.of(day, through), dates);
        assertThrows(BusinessFault.class, () -> OriginalEnergyPhysicsService.selectedDates("2026-10-21", range));

        var source = mock(OriginalHistoryService.class);
        when(source.operationCounts(any(), eq("vehicleControlUnit"), eq(List.of("v1")), any()))
                .thenReturn(new OriginalHistoryService.OperationCounts(2, Map.of("v1", 2L), Map.of(), Map.of(), Map.of()));
        when(source.streamFullSeconds(any(), eq("vehicleControlUnit"), eq("v1"), any(), any()))
                .thenAnswer(call -> {
                    QueryWindow window = call.getArgument(3);
                    Consumer<List<Map<String, Object>>> accept = call.getArgument(4);
                    long first = window.from().getEpochSecond() + 3600;
                    accept.accept(List.of(sample(first, -36), sample(first + 1, 36)));
                    return 2;
                });
        var identity = mock(RequestIdentity.class);
        var output = OriginalEnergyPhysicsService.analyze(identity, source, List.of("v1"),
                Map.of("v1", Map.of("车牌号", "fixture")), List.of(), range, dates, null, null);
        assertEquals("available", output.get("status"));
        assertEquals(List.of(day.toString(), through.toString()), output.get("selectedDates"));
        assertEquals(2, ((List<?>) output.get("dailyTable")).size());
        var first = (Map<?, ?>) ((List<?>) output.get("dailyTable")).getFirst();
        assertEquals(0.005, (Double) first.get("regenKwh"), 0.0001);
        var recon = (Map<?, ?>) ((List<?>) output.get("reconciliation")).getFirst();
        assertNull(recon.get("platformMileageKm"));
        assertNull(recon.get("platformEnergyKwh"));
        var speed = (Map<?, ?>) ((List<?>) output.get("speedTimeDays")).getFirst();
        assertEquals(2.0, ((double[]) speed.get("drivingSeconds"))[6]);
        assertEquals(1.0, ((double[]) speed.get("regenSeconds"))[6]);
        verify(source, times(2)).streamFullSeconds(eq(identity), eq("vehicleControlUnit"), eq("v1"),
                argThat(window -> Set.of(day, through).contains(window.from().atZone(BEIJING).toLocalDate())), any());
    }

    @Test
    void downsampleEnvelopeSeriesPrioritizesDensestAndHighestRangeVehicles() {
        var input = new java.util.ArrayList<Map<String, Object>>();
        Instant base = Instant.parse("2026-12-10T00:00:00Z");
        for (int i = 0; i < 5; i++) {
            input.add(Map.of("vehicleId", "sparse", "plateNo", "sparse", "time", base.plusSeconds(i * 60L).toString(), "value", (double) (i * 20)));
        }
        for (int i = 0; i < 120; i++) {
            input.add(Map.of("vehicleId", "dense", "plateNo", "dense", "time", base.plusSeconds(i * 10L).toString(), "value", (double) (i % 90)));
        }
        var out = ReportDeepDiveHelper.downsampleEnvelopeSeries(input, 1, 200);
        assertEquals(120, out.size());
        assertTrue(out.stream().allMatch(pt -> "dense".equals(pt.get("vehicleId"))));
    }

    private static Map<String, Object> sample(long sec, int current) {
        return Map.of("_epochSec", sec, "S0101010048", 30, "S0101010034", 500, "S0101010031", current);
    }

    private static ReportDeepDiveHelper.FaultItem fault(String id, int level, long duration, String code, Instant from) {
        return new ReportDeepDiveHelper.FaultItem(id, "v1", "fixture", "测试组织", "BEV", level,
                code, code, code, "测试故障", "", false, from, duration, "");
    }

    private static ReportDeepDiveHelper.DailyVehicleOps ops(double km, boolean known, double energy) {
        var item = new ReportDeepDiveHelper.DailyVehicleOps();
        item.online = true;
        item.mileageKm = km;
        item.energyObserved = known;
        item.energyKwh = energy;
        return item;
    }
}
