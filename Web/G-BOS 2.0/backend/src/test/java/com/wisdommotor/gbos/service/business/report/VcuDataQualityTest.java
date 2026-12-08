package com.wisdommotor.gbos.service.business.report;

import com.wisdommotor.gbos.domain.business.fleet.Vehicle;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.env.MockEnvironment;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@Tag("dev")
class VcuDataQualityTest {
    private final OriginalHistoryService source = mock(OriginalHistoryService.class);
    private final RequestIdentity who = mock(RequestIdentity.class);
    private final Map<String, Map<String, Object>> vehicles = Map.of("v1", Map.of("车牌号", "测试车辆"));
    private final QueryWindow window = QueryWindow.from(Map.of("from", "2026-12-04", "to", "2026-12-06"));

    @Test
    void distinguishesWholePacketGapFromMissingSignalAndNoRecords() {
        when(source.vehiclesWithSignals(eq(who), eq("vehicleControlUnit"), eq(List.of("v1")), any()))
                .thenReturn(List.of("v1"));
        long start = window.from().getEpochSecond();
        when(source.streamFullSeconds(eq(who), eq("vehicleControlUnit"), eq("v1"), eq(window), any()))
                .thenAnswer(call -> {
                    Consumer<List<Map<String, Object>>> consume = call.getArgument(4);
                    consume.accept(List.of(sample(start + 25_342, "运行"), sample(start + 32_811, "运行")));
                    consume.accept(List.of(sample(start + 32_870, null), sample(start + 32_870, null),
                            sample(start + 32_871, "运行"), sample(start + 32_872, "停机"), sample(start + 86_400, null)));
                    return 7;
                });

        var result = VcuDataQuality.analyze(who, source, vehicles, window, List.of());
        var samePattern = result.gaps().getFirst();
        assertEquals(VcuDataQuality.Kind.RUNNING_PACKET, samePattern.kind());
        assertEquals(7_469, samePattern.seconds());
        assertEquals("2026-12-04 07:02:22", samePattern.from());
        assertEquals("2026-12-04 09:06:51", samePattern.to());
        assertEquals(5, result.days().getFirst().records());
        assertEquals(1, result.days().getFirst().stopped());
        assertEquals(1, result.days().getFirst().signalGaps());
        assertEquals(1, result.days().get(1).vehiclesWithoutDcdc());
        assertEquals(1, result.days().get(1).packetGaps());
        assertEquals(1, result.days().get(2).vehiclesWithoutRecords());
        assertEquals(List.of(1L, 0L), result.missingDays().stream().map(VcuDataQuality.Coverage::records).toList());
    }

    @Test
    void doesNotJoinPeriodsSeparatedByAnUnselectedDay() {
        when(source.vehiclesWithSignals(eq(who), eq("vehicleControlUnit"), eq(List.of("v1")), any()))
                .thenReturn(List.of("v1"));
        when(source.streamFullSeconds(eq(who), eq("vehicleControlUnit"), eq("v1"), any(), any()))
                .thenAnswer(call -> {
                    QueryWindow part = call.getArgument(3);
                    Consumer<List<Map<String, Object>>> consume = call.getArgument(4);
                    consume.accept(List.of(sample(part.from().getEpochSecond(), "运行")));
                    return 1;
                });

        var dates = List.of(LocalDate.parse("2026-12-04"), LocalDate.parse("2026-12-06"));
        var result = VcuDataQuality.analyze(who, source, vehicles, window, dates);
        assertEquals(dates, result.days().stream().map(VcuDataQuality.Day::date).toList());
        assertEquals(List.of(), result.gaps());
        verify(source).streamFullSeconds(eq(who), eq("vehicleControlUnit"), eq("v1"),
                eq(new QueryWindow(window.from(), window.from().plusSeconds(86_400))), any());
    }

    @Test
    void recordsAnEntireDayWithoutArchiveWithoutJoiningItsNeighbors() {
        when(source.vehiclesWithSignals(eq(who), eq("vehicleControlUnit"), eq(List.of("v1")), any()))
                .thenReturn(List.of("v1"));
        when(source.streamFullSeconds(eq(who), eq("vehicleControlUnit"), eq("v1"), eq(window), any()))
                .thenAnswer(call -> {
                    Consumer<List<Map<String, Object>>> consume = call.getArgument(4);
                    long first = window.from().getEpochSecond();
                    consume.accept(List.of(sample(first + 86_399, "运行"), sample(first + 2 * 86_400, "运行")));
                    return 2;
                });

        var result = VcuDataQuality.analyze(who, source, vehicles, window, List.of());
        assertEquals(List.of(), result.gaps());
        assertEquals(List.of(new VcuDataQuality.Coverage("测试车辆", LocalDate.parse("2026-12-05"), 0)), result.missingDays());
    }

    @Test
    void standaloneReportSharesAndReadsOnlyTheAuthorizedVcuArchive() {
        var actor = new RequestIdentity("test", 1L, 2L);
        var fleet = mock(FleetMapper.class);
        var assets = mock(AssetReadMapper.class);
        @SuppressWarnings("unchecked")
        var provider = (ObjectProvider<OriginalHistoryService>) mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(source);
        when(fleet.search("test", 1L, "", "", 5001, 0))
                .thenReturn(List.of(new Vehicle("v1", "test", 1L, "vin", "测试车辆", "BEV", 1)));
        when(assets.metadata("test", 1L, List.of("v1")))
                .thenReturn(List.of(Map.of("vehicleId", "v1", "车牌号", "测试车辆")));
        when(source.vehiclesWithSignals(eq(actor), eq("vehicleControlUnit"), eq(List.of("v1")), any()))
                .thenReturn(List.of());
        var service = new ReportService(null, null, fleet, assets, null, null, null, provider,
                new MockEnvironment().withProperty("gbos.original-history.enabled", "true"));
        var filters = Map.of("from", "2026-12-04", "to", "2026-12-06", "vehicleIds", "v1",
                "reportTemplate", "vcu_data_quality");
        var report = service.vehicleProfile(actor, new BusinessQueryBo(1, 20, filters));
        assertEquals("vcu_data_quality", report.get("reportTemplate"));
        var quality = (VcuDataQuality.Result) report.get("dataQuality");
        assertEquals(1, quality.requestedVehicles());
        assertEquals(3, quality.days().size());
        assertEquals("vcu_data_quality", service.profileShareFilters(actor, filters).get("reportTemplate"));
    }

    private static Map<String, Object> sample(long second, String state) {
        return state == null ? Map.of("_epochSec", second, "S0101040001", "a")
                : Map.of("_epochSec", second, "S0101010007", state);
    }
}
