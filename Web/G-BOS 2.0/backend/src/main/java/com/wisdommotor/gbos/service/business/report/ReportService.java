package com.wisdommotor.gbos.service.business.report;

import com.wisdommotor.gbos.domain.business.fleet.Vehicle;
import com.wisdommotor.gbos.domain.business.geofence.FenceGeometry;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetrySample;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetryTotals;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmEventMapper;
import com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.monitoring.MonitoringService;
import com.wisdommotor.gbos.service.business.support.FaultCodeCatalog;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.*;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;

/** 运营和五类报表共享事实计算；数据库分页、计算上限及未知值保持明确语义。 */
@Service
@Transactional(readOnly = true)
public class ReportService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final List<String> ALARM_TYPES =
            List.of(
                    "超速报警",
                    "超速报警(平台)",
                    "疲劳驾驶",
                    "疲劳驾驶(平台)",
                    "进入围栏报警",
                    "离开围栏报警",
                    "线路偏离报警",
                    "围栏超速",
                    "进线路报警",
                    "出线路报警",
                    "路段超速报警",
                    "前向碰撞报警",
                    "车道偏离报警",
                    "车距过近报警",
                    "行人碰撞报警",
                    "频繁变道报警",
                    "道路标识超限报警",
                    "障碍物报警",
                    "急加速报警",
                    "急减速报警",
                    "急转弯报警");
    private final TelemetryService telemetry;
    private final TelemetryMapper telemetryMapper;
    private final FleetMapper fleet;
    private final AssetReadMapper assets;
    private final AlarmEventService alarms;
    private final AlarmEventMapper alarmMapper;
    private final MonitoringService monitoring;
    private final ObjectProvider<OriginalHistoryService> originalHistoryProvider;
    private final boolean originalHistoryEnabled;

    /** 所有读模型经领域服务或Mapper读取，不使用前端种子或静态演示趋势。 */
    @Autowired
    public ReportService(
            TelemetryService telemetry,
            TelemetryMapper telemetryMapper,
            FleetMapper fleet,
            AssetReadMapper assets,
            AlarmEventService alarms,
            AlarmEventMapper alarmMapper,
            MonitoringService monitoring,
            ObjectProvider<OriginalHistoryService> originalHistoryProvider,
            Environment environment) {
        this.telemetry = telemetry;
        this.telemetryMapper = telemetryMapper;
        this.fleet = fleet;
        this.assets = assets;
        this.alarms = alarms;
        this.alarmMapper = alarmMapper;
        this.monitoring = monitoring;
        this.originalHistoryProvider = originalHistoryProvider;
        this.originalHistoryEnabled =
                environment != null
                        && Boolean.parseBoolean(
                                environment.getProperty("gbos.original-history.enabled", "false"));
    }

    private OriginalHistoryService originalHistory() {
        return originalHistoryEnabled && originalHistoryProvider != null
                ? originalHistoryProvider.getIfAvailable()
                : null;
    }

    /** 固定入口先校验，再按业务语义选择事实与聚合方式。 */
    public BusinessPageVo query(RequestIdentity who, String report, BusinessQueryBo query) {
        if (!Set.of(
                        "energy",
                        "energy-analysis",
                        "air-usage",
                        "ac-temperature",
                        "charge",
                        "fault",
                        "offline",
                        "today",
                        "running",
                        "alarm-stat",
                        "driving",
                        "mileage-trend")
                .contains(report)) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未知报表入口");
        if (report.equals("mileage-trend")) return mileageTrend(who, query);
        if (report.equals("fault")) {
            var filters = new LinkedHashMap<>(query.filters());
            filters.put("faultOnly", "true");
            return alarms.query(who, new BusinessQueryBo(query.page(), query.pageSize(), filters));
        }
        if (report.equals("offline")) return offline(who, query);
        if (report.equals("alarm-stat")) return alarmStatistics(who, query);
        var data = load(who, query);
        if (report.equals("ac-temperature")) return temperatures(data, query);
        if (report.equals("charge")) return charges(who, data, query);
        var grouped =
                data.points().stream()
                        .collect(
                                Collectors.groupingBy(
                                        point ->
                                                point.vehicleId()
                                                        + "|"
                                                        + period(point.recordedAt(), query),
                                        LinkedHashMap::new,
                                        Collectors.toList()));
        Map<String, List<Map<String, Object>>> events =
                report.equals("driving")
                        ? alarms.facts(who, query).stream()
                                .collect(
                                        Collectors.groupingBy(
                                                row ->
                                                        row.get("vehicleId")
                                                                + "|"
                                                                + period(
                                                                        (Instant) row.get("报警开始时间"),
                                                                        query)))
                        : Map.of();
        var rows = new ArrayList<Map<String, Object>>();
        for (var entry : grouped.entrySet()) {
            var points = entry.getValue();
            String vehicle = points.getFirst().vehicleId();
            var row = daily(points, data.vehicles().get(vehicle), query);
            row.put("_id", entry.getKey());
            if (report.equals("today")
                    && !points.getFirst()
                            .recordedAt()
                            .atZone(ZONE)
                            .toLocalDate()
                            .equals(LocalDate.now(ZONE))) continue;
            if (report.equals("running")
                    && !query.value("显示未运行车辆").equals("true")
                    && ((Number) row.get("行驶时长(分钟)")).doubleValue() == 0) continue;
            if (report.equals("driving"))
                score(row, events.getOrDefault(entry.getKey(), List.of()));
            rows.add(row);
        }
        var original = originalHistory();
        if (original != null
                && Set.of("running", "driving", "today", "energy", "energy-analysis", "air-usage").contains(report)) {
            Set<String> nativeVehicles =
                    data.points().stream()
                            .map(TelemetrySample::vehicleId)
                            .collect(Collectors.toSet());
            List<String> archiveCandidates =
                    data.vehicles().keySet().stream()
                            .filter(vid -> report.equals("running") || !nativeVehicles.contains(vid))
                            .toList();
            if (!archiveCandidates.isEmpty()) {
                rows.addAll(originalOperationalRows(
                        who, original, data.vehicles(), archiveCandidates, grouped.keySet(), report, query));
            }
        }
        if (report.equals("running") && query.value("显示未运行车辆").equals("true")) {
            var seen =
                    rows.stream()
                            .map(row -> String.valueOf(row.get("vehicleId")))
                            .collect(Collectors.toSet());
            for (var entry : data.vehicles().entrySet())
                if (!seen.contains(entry.getKey())) {
                    var row = new LinkedHashMap<>(entry.getValue());
                    row.put("运行时长", "未知");
                    row.put("数据完整性", "当前区间暂无运行遥测采样，不能认定为零里程");
                    rows.add(row);
                }
        }
        return summary(rows, query, report);
    }

    /**
     * 只返回按北京自然日汇总的里程趋势，不装配33列报表行。
     * 概览与大屏只需要7/30个点，不应为此加载原始定位点而触发2万点上限。
     */
    private BusinessPageVo mileageTrend(RequestIdentity who, BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        if (Duration.between(window.from(), window.to()).compareTo(Duration.ofDays(31)) > 0)
            throw new BusinessFault("QUERY_TOO_LARGE", "里程趋势单次最多31天，请分段查询");
        String vehicle = query.value("vehicleId");
        var byDay = new TreeMap<String, Double>();
        for (var row :
                telemetry.dailyMileage(who, vehicle, window.from(), window.to())) {
            if (row.get("day") == null || !(row.get("km") instanceof Number km)) continue;
            byDay.merge(String.valueOf(row.get("day")), km.doubleValue(), Double::sum);
        }
        var original = originalHistory();
        if (original != null) {
            var visible = visibleVehicles(who, query);
            List<String> targetVehicles = List.copyOf(visible.keySet());
            if (!targetVehicles.isEmpty()) {
                Set<String> nativeMileageVehicles =
                        telemetryMapper.mileageTrend(who.tenantId(), who.deptId(), targetVehicles, window.from(), window.to())
                                .stream()
                                .filter(r -> r.dashboardObserved() || r.gpsObserved())
                                .map(TelemetryMapper.MileageTrendRow::vehicleId)
                                .collect(Collectors.toSet());
                List<String> missingIds =
                        targetVehicles.stream()
                                .filter(id -> !nativeMileageVehicles.contains(id))
                                .toList();
                for (var fact : original.dailyFactsBatch(who, List.of("energy"), missingIds, window)) {
                    double km = asDouble(fact.values().get("mileage"));
                    if (km > 0) byDay.merge(fact.date().toString(), km, Double::sum);
                }
            }
        }
        double total = byDay.values().stream().mapToDouble(Double::doubleValue).sum();
        return new BusinessPageVo(
                new ArrayList<>(),
                0,
                1,
                query.pageSize(),
                Map.of("trend", series(byDay), "mileage", BigDecimal.valueOf(total)));
    }

    /** 固定发送当时的筛选范围，接收方打开时仍按其当时的权限取数。 */
    public Map<String, String> profileShareFilters(RequestIdentity who, Map<String, String> input) {
        if (input == null || input.get("from") == null || input.get("to") == null)
            throw new BusinessFault("QUERY_INVALID", "请选择报告的起止日期");
        var filters = new LinkedHashMap<String, String>();
        filters.put("from", LocalDate.parse(input.get("from")).toString());
        filters.put("to", LocalDate.parse(input.get("to")).toString());
        var window = QueryWindow.from(filters);
        if (Duration.between(window.from(), window.to()).compareTo(Duration.ofDays(31)) > 0)
            throw new BusinessFault("QUERY_TOO_LARGE", "图文报告单次最多查询31天");
        String rawVehicles = Objects.toString(input.get("vehicleIds"), "");
        if (rawVehicles.length() > 325_000)
            throw new BusinessFault("QUERY_TOO_LARGE", "报告最多包含5000辆车");
        if (!rawVehicles.isBlank()) filters.put("vehicleIds", rawVehicles);
        var query = new BusinessQueryBo(1, 20, filters);
        var requested = parseVehicleIds(query);
        var allowed = visibleVehicles(who, query);
        if (allowed.isEmpty() || !allowed.keySet().containsAll(requested))
            throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "报告车辆不可访问");
        filters.put("vehicleIds", String.join(",", allowed.keySet().stream().sorted().toList()));
        String subsystem = Objects.toString(input.get("subsystem"), "");
        if (!subsystem.isBlank()) {
            filters.put("subsystem", DbcSystem.resolve(subsystem).path());
            String field = Objects.toString(input.get("signalField"), "").strip();
            if (field.length() > 128) throw new BusinessFault("QUERY_INVALID", "信号名称过长");
            if (!field.isBlank()) filters.put("signalField", field);
        }
        if ("vcu_data_quality".equals(input.get("reportTemplate"))) {
            filters.put("reportTemplate", "vcu_data_quality");
        }
        return Map.copyOf(filters);
    }

    public Map<String, Object> sharedVehicleProfile(RequestIdentity who, Map<String, String> shared) {
        var filters = new LinkedHashMap<>(shared);
        var requested = parseVehicleIds(new BusinessQueryBo(1, 20, filters));
        var allowed = visibleVehicles(who, new BusinessQueryBo(1, 20, filters));
        if (requested.isEmpty() || allowed.isEmpty())
            throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "当前账号无权查看此报告涉及的车辆");
        filters.put("vehicleIds", String.join(",", allowed.keySet()));
        return vehicleProfile(who, new BusinessQueryBo(1, 20, filters));
    }

    /** 聚合单车或授权车队的里程趋势、速度分布、工况占比与故障码排行，用于图文报告展示。 */
    public Map<String, Object> vehicleProfile(RequestIdentity who, BusinessQueryBo query) {
        QueryWindow window = QueryWindow.from(query.filters());
        if (Duration.between(window.from(), window.to()).compareTo(Duration.ofDays(31)) > 0)
            throw new BusinessFault("QUERY_TOO_LARGE", "图文报告单次最多查询31天，请缩小时间范围");
        var vehicles = visibleVehicles(who, query);
        String vehicleId = query.value("vehicleId");
        var requestedIds = parseVehicleIds(query);
        Map<String, Object> profile = new LinkedHashMap<>();
        String scope =
                !vehicleId.isBlank() || requestedIds.size() == 1
                        ? "vehicle"
                        : !requestedIds.isEmpty() ? "subset" : "fleet";
        String focusVehicleId =
                !vehicleId.isBlank()
                        ? vehicleId
                        : requestedIds.size() == 1 ? requestedIds.iterator().next() : "";
        profile.put("scope", scope);
        String reportTpl = query.value("reportTemplate").isBlank() ? "comprehensive" : query.value("reportTemplate");
        profile.put("reportTemplate", reportTpl);
        profile.put("vehicleId", focusVehicleId);
        profile.put("vehicleIds", List.copyOf(requestedIds));
        profile.put("vehicleCount", vehicles.size());
        profile.put("from", window.from().atZone(ZONE).toLocalDate().toString());
        profile.put("to", window.to().minusSeconds(1).atZone(ZONE).toLocalDate().toString());
        profile.put("generatedAt", Instant.now().toString());
        if (!focusVehicleId.isBlank() && vehicles.containsKey(focusVehicleId)) {
            profile.put("vehicle", vehicles.get(focusVehicleId));
        }
        // 数据完整性专题只读 VCU 归档。普通报告和无权限车辆时保留现有响应结构。
        boolean qualityOnly = "vcu_data_quality".equals(reportTpl);
        if (vehicles.isEmpty() || qualityOnly) {
            profile.put(
                    "summary",
                    Map.of(
                            "totalMileage", 0.0,
                            "totalPoints", 0L,
                            "operationSamples", 0L,
                            "gpsPoints", 0L,
                            "totalAlarms", 0L,
                            "totalFaults", 0L));
            profile.put("dailyMileage", List.of());
            profile.put("dailySpeed", List.of());
            profile.put("speedBuckets", List.of());
            profile.put("faultCodes", List.of());
            profile.put("alarmTypes", List.of());
            profile.put("recentEvents", List.of());
            profile.put("highlights", vehicles.isEmpty() ? List.of("当前筛选范围内未找到有权限访问的车辆。") : List.of());
            profile.put("suggestions", vehicles.isEmpty() ? List.of("请确认所选车辆或组织范围是否正确。") : List.of());
            if (qualityOnly) {
                profile.put("dataQuality", VcuDataQuality.analyze(who, originalHistory(), vehicles, window, List.of()));
            }
            return profile;
        }
        List<String> ids = List.copyOf(vehicles.keySet());
        var dailyMileage = new TreeMap<LocalDate, BigDecimal>();
        var observedVehicleSets = new TreeMap<LocalDate, Set<String>>();
        var receivedVehicleSets = new TreeMap<LocalDate, Set<String>>();
        var mileageRows = telemetryMapper.mileageTrend(who.tenantId(), who.deptId(), ids, window.from(), window.to());
        for (var row : mileageRows) {
            var asset = vehicles.get(row.vehicleId());
            if (asset == null) continue;
            var delta =
                    "GPS里程".equals(asset.get("里程方案"))
                            ? row.gpsMileage()
                            : row.dashboardMileage();
            dailyMileage.merge(row.businessDate(), delta == null ? BigDecimal.ZERO : delta, BigDecimal::add);
            receivedVehicleSets.computeIfAbsent(row.businessDate(), unused -> new HashSet<>()).add(row.vehicleId());
            boolean gps = "GPS里程".equals(asset.get("里程方案"));
            if (gps ? row.gpsObserved() : row.dashboardObserved()) {
                observedVehicleSets.computeIfAbsent(row.businessDate(), unused -> new HashSet<>()).add(row.vehicleId());
            }
        }
        var telemetrySummary =
                telemetryMapper.speedAndEnergySummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var speedTrendRows =
                new ArrayList<>(telemetryMapper.dailySpeedTrend(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to()));
        var alarmOverview =
                alarmMapper.alarmOverview(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var faultCodes =
                new ArrayList<>(alarmMapper.faultCodeSummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to(), 12));
        var alarmTypes =
                new ArrayList<>(alarmMapper.alarmTypeBreakdown(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to(), 8));
        var recentFilters = new LinkedHashMap<>(query.filters());
        recentFilters.putIfAbsent("from", profile.get("from").toString());
        recentFilters.putIfAbsent("to", profile.get("to").toString());
        var recentEvents =
                new ArrayList<>(alarms.query(who, new BusinessQueryBo(1, 30, recentFilters)).rows().stream()
                        .filter(row -> vehicles.containsKey(String.valueOf(row.get("vehicleId"))))
                        .limit(12)
                        .toList());

        var hourlyTelemetryRows =
                telemetryMapper.hourlyTelemetrySummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var hourlyAlarmRows =
                alarmMapper.hourlyAlarmSummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var vehicleTelemetryRows =
                telemetryMapper.vehicleTelemetrySummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var vehicleAlarmRows =
                alarmMapper.vehicleAlarmSummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var dailyAlarmRows =
                alarmMapper.dailyAlarmTrend(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var vehicleMileages = new HashMap<String, Double>();
        for (var row : mileageRows) {
            var asset = vehicles.get(row.vehicleId());
            if (asset == null) continue;
            var delta =
                    "GPS里程".equals(asset.get("里程方案"))
                            ? row.gpsMileage()
                            : row.dashboardMileage();
            vehicleMileages.merge(
                    row.vehicleId(),
                    delta == null ? 0.0 : delta.doubleValue(),
                    Double::sum);
        }

        long nativeTotalPoints = asLong(telemetrySummary.get("total_points"));
        long gpsPoints = asLong(telemetrySummary.get("gps_points"));
        long movingPoints = asLong(telemetrySummary.get("moving_points"));
        long idlePoints = asLong(telemetrySummary.get("idle_points"));
        long parkedPoints = asLong(telemetrySummary.get("parked_points"));
        long acPoints = asLong(telemetrySummary.get("ac_points"));
        long overspeedPoints = asLong(telemetrySummary.get("overspeed_points"));
        long bucketZero = asLong(telemetrySummary.get("bucket_zero"));
        long bucketLow = asLong(telemetrySummary.get("bucket_low"));
        long bucketMid = asLong(telemetrySummary.get("bucket_mid"));
        long bucketHigh = asLong(telemetrySummary.get("bucket_high"));
        long bucketOverspeed = asLong(telemetrySummary.get("bucket_overspeed"));
        double avgSpeed = round2(asDouble(telemetrySummary.get("avg_speed")));
        double movingAvgSpeed = round2(asDouble(telemetrySummary.get("moving_avg_speed")));
        double maxSpeed = round2(asDouble(telemetrySummary.get("max_speed")));
        Double avgSoc = telemetrySummary.get("avg_soc") == null ? null : round2(asDouble(telemetrySummary.get("avg_soc")));

        long totalAlarms = asLong(alarmOverview.get("totalAlarms"));
        long totalFaults = asLong(alarmOverview.get("totalFaults"));
        long unprocessedAlarms = asLong(alarmOverview.get("unprocessedAlarms"));
        long level3 = asLong(alarmOverview.get("level3"));
        long level2 = asLong(alarmOverview.get("level2"));
        long level1 = asLong(alarmOverview.get("level1"));
        long level0 = asLong(alarmOverview.get("level0"));

        var hourlyProfile = buildHourlyProfile(hourlyTelemetryRows, hourlyAlarmRows);
        var dailyAlarmsMap = new TreeMap<LocalDate, long[]>();
        for (var row : dailyAlarmRows) {
            if (row.get("business_date") == null) continue;
            LocalDate day = LocalDate.parse(String.valueOf(row.get("business_date")));
            dailyAlarmsMap.put(day, new long[] {asLong(row.get("alarms")), asLong(row.get("faults"))});
        }

        var original = originalHistory();
        long origSamples = 0L;
        OriginalProfileOverlay origOverlayResult = null;
        Set<String> origAlarmIdSet = Set.of();
        var extraVehicleTelemetry = new ArrayList<Map<String, Object>>();
        var extraVehicleAlarms = new ArrayList<Map<String, Object>>();
        if (original != null) {
            Set<String> nativeTeleIds =
                    vehicleTelemetryRows.stream()
                            .filter(r -> asLong(r.get("points")) > 0)
                            .map(r -> String.valueOf(r.get("vehicleId")))
                            .collect(Collectors.toSet());
            Set<String> nativeAlarmIds =
                    vehicleAlarmRows.stream()
                            .map(r -> String.valueOf(r.get("vehicleId")))
                            .collect(Collectors.toSet());
            List<String> origTeleIds = ids.stream().filter(id -> !nativeTeleIds.contains(id)).toList();
            List<String> origAlarmIds = ids.stream().filter(id -> !nativeAlarmIds.contains(id)).toList();
            origAlarmIdSet = Set.copyOf(origAlarmIds);
            if (!origTeleIds.isEmpty() || !origAlarmIds.isEmpty()) {
                List<String> batchIds =
                        ids.stream()
                                .filter(id -> !nativeTeleIds.contains(id) || !nativeAlarmIds.contains(id))
                                .toList();
                var batch = original.dailyFactsBatch(
                        who, List.of("energy", "charge", "alarm-stat", "fault"), batchIds, window);
                var origOverlay = buildOriginalProfileOverlay(
                        who, original, vehicles, origTeleIds, origAlarmIds, batch, window);
                origOverlayResult = origOverlay;
                origSamples = origOverlay.operationSamples;
                origOverlay.dailyMileage.forEach((d, km) -> dailyMileage.merge(d, km, BigDecimal::add));
                origOverlay.vehicleMileages.forEach((vid, km) -> vehicleMileages.merge(vid, km, Double::sum));
                origOverlay.observedVehicles.forEach((d, vids) ->
                        observedVehicleSets.computeIfAbsent(d, unused -> new HashSet<>()).addAll(vids));
                origOverlay.receivedVehicles.forEach((d, vids) ->
                        receivedVehicleSets.computeIfAbsent(d, unused -> new HashSet<>()).addAll(vids));
                if (origOverlay.maxSpeed > 0) {
                    maxSpeed = round2(Math.max(maxSpeed, origOverlay.maxSpeed));
                }
                if (!origOverlay.dailySpeedRows.isEmpty()) {
                    mergeDailySpeedRows(speedTrendRows, origOverlay.dailySpeedRows);
                }
                if (origOverlay.operationSamples > 0) {
                    long totalCombined = nativeTotalPoints + origOverlay.operationSamples;
                    avgSpeed = totalCombined > 0
                            ? round2((avgSpeed * nativeTotalPoints + origOverlay.avgSpeed * origOverlay.operationSamples) / totalCombined)
                            : origOverlay.avgSpeed;
                    movingAvgSpeed = (movingPoints + origOverlay.movingPoints) > 0
                            ? round2((movingAvgSpeed * movingPoints + origOverlay.movingAvgSpeed * origOverlay.movingPoints) / (movingPoints + origOverlay.movingPoints))
                            : origOverlay.movingAvgSpeed;
                    avgSoc = blendSoc(avgSoc, nativeTotalPoints, origOverlay.avgSoc, origOverlay.operationSamples);
                    movingPoints += origOverlay.movingPoints;
                    idlePoints += origOverlay.idlePoints;
                    parkedPoints += origOverlay.parkedPoints;
                    acPoints += origOverlay.acPoints;
                    overspeedPoints += origOverlay.overspeedPoints;
                    bucketZero += origOverlay.bucketZero;
                    bucketLow += origOverlay.bucketLow;
                    bucketMid += origOverlay.bucketMid;
                    bucketHigh += origOverlay.bucketHigh;
                    bucketOverspeed += origOverlay.bucketOverspeed;
                    mergeHourlyProfile(hourlyProfile, origOverlay.hourlyPoints, origOverlay.hourlyAvgSpeed,
                            origOverlay.hourlyMaxSpeed, origOverlay.hourlyAlarms, origOverlay.hourlyFaults);
                    extraVehicleTelemetry.addAll(origOverlay.vehicleTelemetryRows);
                }
                if (origOverlay.totalAlarms > 0 || origOverlay.totalFaults > 0) {
                    totalAlarms += origOverlay.totalAlarms;
                    totalFaults += origOverlay.totalFaults;
                    level3 += origOverlay.level3;
                    level2 += origOverlay.level2;
                    level1 += origOverlay.level1;
                    level0 += origOverlay.level0;
                    mergeFaultCodes(faultCodes, origOverlay.faultCodes);
                    mergeAlarmTypes(alarmTypes, origOverlay.alarmTypes);
                    mergeRecentEvents(recentEvents, origOverlay.recentEvents);
                    origOverlay.dailyAlarms.forEach((day, counts) ->
                            dailyAlarmsMap.merge(day, counts, (a, b) -> new long[] {a[0] + b[0], a[1] + b[1]}));
                    extraVehicleAlarms.addAll(origOverlay.vehicleAlarmRows);
                    if (origOverlay.operationSamples == 0) {
                        mergeHourlyProfile(hourlyProfile, Map.of(), Map.of(), Map.of(),
                                origOverlay.hourlyAlarms, origOverlay.hourlyFaults);
                    }
                }
            }
        }

        double totalMileage =
                dailyMileage.values().stream()
                        .reduce(BigDecimal.ZERO, BigDecimal::add)
                        .setScale(2, RoundingMode.HALF_UP)
                        .doubleValue();
        long totalPoints = nativeTotalPoints + origSamples;
        long totalDenominator = totalPoints > 0 ? totalPoints : (movingPoints + idlePoints + parkedPoints);
        double idleRate = totalDenominator > 0 ? round2(100.0 * idlePoints / totalDenominator) : 0.0;
        double overspeedRate = totalDenominator > 0 ? round2(100.0 * overspeedPoints / totalDenominator) : 0.0;
        double acUsageRate = totalDenominator > 0 ? round2(100.0 * acPoints / totalDenominator) : 0.0;
        double alarmsPer100Km = totalMileage > 0.5 ? round2(totalAlarms * 100.0 / totalMileage) : 0.0;
        double mtbfKm = totalFaults > 0 ? round2(totalMileage / totalFaults) : round2(totalMileage);
        int healthScore =
                computeHealthScore(
                        vehicles.size(),
                        level3,
                        level2,
                        level1,
                        unprocessedAlarms,
                        overspeedRate);

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalMileage", totalMileage);
        summary.put("totalPoints", totalPoints);
        summary.put("operationSamples", totalPoints);
        summary.put("gpsPoints", gpsPoints);
        summary.put("movingPoints", movingPoints);
        summary.put("idlePoints", idlePoints);
        summary.put("parkedPoints", parkedPoints);
        summary.put("avgSpeed", avgSpeed);
        summary.put("movingAvgSpeed", movingAvgSpeed);
        summary.put("maxSpeed", maxSpeed);
        summary.put("avgSoc", avgSoc);
        summary.put("idleRate", idleRate);
        summary.put("overspeedRate", overspeedRate);
        summary.put("acUsageRate", acUsageRate);
        summary.put("alarmsPer100Km", alarmsPer100Km);
        summary.put("mtbfKm", mtbfKm);
        summary.put("healthScore", healthScore);
        summary.put("healthGrade", healthGrade(healthScore));
        summary.put("totalAlarms", totalAlarms);
        summary.put("totalFaults", totalFaults);
        summary.put("unprocessedAlarms", unprocessedAlarms);
        summary.put(
                "levelCounts",
                Map.of(
                        "level3", level3,
                        "level2", level2,
                        "level1", level1,
                        "level0", level0));

        var dailyMileageList =
                dailyMileage.entrySet().stream()
                        .map(
                                e ->
                                        Map.<String, Object>of(
                                                "date",
                                                e.getKey().toString(),
                                                "mileage",
                                                e.getValue().setScale(2, RoundingMode.HALF_UP).doubleValue()))
                        .toList();
        var mergedVehicleTelemetry = new ArrayList<>(vehicleTelemetryRows);
        mergedVehicleTelemetry.addAll(extraVehicleTelemetry);
        var mergedVehicleAlarms = new ArrayList<>(vehicleAlarmRows);
        mergedVehicleAlarms.addAll(extraVehicleAlarms);
        var vehicleRanking =
                buildVehicleRanking(vehicles, vehicleMileages, mergedVehicleTelemetry, mergedVehicleAlarms);
        var dailyAlarmsList =
                dailyAlarmsMap.entrySet().stream()
                        .map(
                                entry ->
                                        Map.<String, Object>of(
                                                "date", entry.getKey().toString(),
                                                "alarms", entry.getValue()[0],
                                                "faults", entry.getValue()[1]))
                        .toList();
        LocalDate firstDate = window.from().atZone(ZONE).toLocalDate();
        LocalDate anchor = window.to().minusNanos(1).atZone(ZONE).toLocalDate();
        LocalDate today = LocalDate.now(ZONE);
        LocalDate completedThrough = anchor;
        if (!anchor.isBefore(today)) completedThrough = today.minusDays(1);
        else if (window.to().isBefore(anchor.plusDays(1).atStartOfDay(ZONE).toInstant()))
            completedThrough = anchor.minusDays(1);

        var comparableDays = new TreeMap<LocalDate, Double>();
        var mileageCoverage = new ArrayList<Map<String, Object>>();
        for (LocalDate day = firstDate; !day.isAfter(anchor); day = day.plusDays(1)) {
            int observed = observedVehicleSets.getOrDefault(day, Set.of()).size();
            boolean fullDate = !day.isAfter(completedThrough)
                    && !day.atStartOfDay(ZONE).toInstant().isBefore(window.from());
            String status = !fullDate ? "incomplete" : observed == 0 ? "missing"
                    : observed < ids.size() ? "partial" : "observed";
            mileageCoverage.add(Map.of("date", day.toString(), "status", status,
                    "vehiclesWithMileage", observed,
                    "vehiclesWithTelemetry", receivedVehicleSets.getOrDefault(day, Set.of()).size(),
                    "vehiclesInScope", ids.size()));
            if (status.equals("observed")) comparableDays.put(day, dailyMileage.get(day).doubleValue());
        }
        var prediction = buildForecast(comparableDays, completedThrough, anchor,
                dailyAlarmsList, hourlyProfile, vehicleRanking, summary);
        profile.put("mileageCoverage", mileageCoverage);

        profile.put("summary", summary);
        profile.put("dailyMileage", dailyMileageList);
        profile.put("dailyAlarms", dailyAlarmsList);
        profile.put(
                "dailySpeed",
                speedTrendRows.stream()
                        .map(
                                row ->
                                        Map.<String, Object>of(
                                                "date", String.valueOf(row.get("business_date")),
                                                "avgSpeed", round2(asDouble(row.get("avg_speed"))),
                                                "maxSpeed", round2(asDouble(row.get("max_speed"))),
                                                "points", asLong(row.get("points"))))
                        .toList());
        profile.put(
                "speedBuckets",
                List.of(
                        Map.of("label", "0 (停车/怠速)", "count", bucketZero),
                        Map.of("label", "1-30 km/h", "count", bucketLow),
                        Map.of("label", "30-60 km/h", "count", bucketMid),
                        Map.of("label", "60-80 km/h", "count", bucketHigh),
                        Map.of("label", ">80 km/h", "count", bucketOverspeed)));
        profile.put("hourlyProfile", hourlyProfile);
        profile.put("vehicleRanking", vehicleRanking);
        profile.put("prediction", prediction);
        profile.put("faultCodes", faultCodes);
        profile.put("alarmTypes", alarmTypes);
        profile.put("recentEvents", recentEvents);

        // Phase 1 深度专题模型：VCU 故障分析汇报 + 组织总体运行月报
        int minFaultLevel = Math.max(0, (int) parseNum(query.value("minFaultLevel")));
        int exactFaultLevel = Math.max(0, (int) parseNum(query.value("exactFaultLevel")));
        int minFaultDurationSec = Math.max(0, (int) parseNum(query.value("minFaultDurationSec")));
        List<ReportDeepDiveHelper.FaultItem> deepFaultItems = buildDeepFaultItems(
                who, vehicles, ids, origAlarmIdSet, origOverlayResult, recentFilters);
        var faultReport = ReportDeepDiveHelper.buildFaultReport(
                deepFaultItems,
                vehicles,
                minFaultLevel,
                exactFaultLevel,
                minFaultDurationSec,
                profile.get("from").toString(),
                profile.get("to").toString());
        profile.put("faultReport", faultReport);

        var dailyOpsMatrix = buildDailyOpsMatrix(
                who, ids, vehicles, mileageRows, origOverlayResult, window);
        var fleetOps = ReportDeepDiveHelper.buildFleetOpsReport(
                vehicles, dailyOpsMatrix, firstDate, anchor);
        profile.put("fleetOps", fleetOps);

        boolean includePhysics = "regen_trip".equals(reportTpl) || "true".equals(query.value("includePhysics"));
        var selectedDates = includePhysics
                ? OriginalEnergyPhysicsService.selectedDates(query.value("regenDates"), window)
                : List.<LocalDate>of();
        Object regenStatus = null;
        if (includePhysics) {
            Double elecPrice = parseNullableNum(query.value("electricityPrice"));
            Double ratedCap = parseNullableNum(query.value("ratedBatteryKwh"));
            var physicsDaily = original == null
                    ? List.<OriginalHistoryService.KindDaily>of()
                    : original.dailyFactsBatch(who, List.of("energy", "charge"), ids, window);
            var regenReport = OriginalEnergyPhysicsService.analyze(
                    who, original, ids, vehicles, physicsDaily, window,
                    selectedDates, elecPrice, ratedCap);
            regenStatus = regenReport.get("status");
            profile.put("regenReport", regenReport);
        }
        if ("true".equals(query.value("includeDataQuality"))) {
            profile.put("dataQuality", VcuDataQuality.analyze(who, original, vehicles, window, selectedDates));
        }

        String subsystem = query.value("subsystem");
        if (!subsystem.isBlank() && !("regen_trip".equals(reportTpl) && "available".equals(regenStatus))) {
            profile.put(
                    "subsystemAnalysis",
                    buildSubsystemAnalysis(
                            who,
                            ids,
                            subsystem,
                            query.value("signalField"),
                            window));
        }
        populateInsights(profile, summary, faultCodes, vehicles.size());
        return profile;
    }

    private static final class SignalFields {
        static final Set<String> NAMES = names();
        private static Set<String> names() {
            try (var stream=ReportService.class.getResourceAsStream("/original-signal-names.json")) {
                return Set.copyOf(new com.fasterxml.jackson.databind.ObjectMapper()
                    .readValue(stream, new com.fasterxml.jackson.core.type.TypeReference<Map<String,String>>() {}).values());
            } catch (java.io.IOException error) {
                throw new IllegalStateException("无法加载信号字典",error);
            }
        }
    }

    private final java.util.concurrent.Semaphore signalReads = new java.util.concurrent.Semaphore(2);

    /** Full resolution statistics for one visible vehicle, independent of the overview sample. */
    public Map<String,Object> signalWindow(RequestIdentity who, BusinessQueryBo query) {
        String id = query.value("vehicleId"), field = query.value("signalField");
        if (id.isBlank() || field.isBlank() || field.length()>256 || field.startsWith("_")
                || !visibleVehicles(who, new BusinessQueryBo(1,1,Map.of("vehicleId",id))).containsKey(id))
            throw new BusinessFault("QUERY_INVALID","请选择可见车辆和有效信号");
        String system = DbcSystem.resolve(query.value("subsystem")).path();
        var window = QueryWindow.from(query.filters());
        if (Duration.between(window.from(),window.to()).compareTo(Duration.ofDays(31))>0)
            throw new BusinessFault("QUERY_TOO_LARGE","单次最多分析31天");
        int width;
        try { width = Math.clamp(Integer.parseInt(query.value("pixels")), 240, 2048); }
        catch (NumberFormatException invalid) { width = 900; }
        if (!signalReads.tryAcquire()) throw new BusinessFault("QUERY_BUSY","正在读取其他信号，请稍后重试");
        try {
            boolean categorical = "state".equals(query.value("mode"));
            if (categorical && !SignalFields.NAMES.contains(field))
                throw new BusinessFault("QUERY_INVALID","此信号不在状态字典中");
            var data = new SignalWindow(field, categorical);
            var history = originalHistory();
            int read = history == null ? 0 : history.streamSignal(who,system,id,window,field,data::add);
            if (read == 0) {
                // The native source is paginated newest first. Sort bounded hourly batches before analysis.
                for (Instant start=window.from(); start.isBefore(window.to()); start=start.plusSeconds(3600)) {
                    Instant end = start.plusSeconds(3600);
                    if (end.isAfter(window.to())) end=window.to();
                    var filters = Map.of("vehicleId",id,"from",start.toString(),"to",end.toString());
                    var values = new TreeMap<Instant,Object>();
                    for (int page=1;;page++) {
                        var batch = telemetry.signals(who,system,new BusinessQueryBo(page,200,filters));
                        for (var row : batch.rows()) {
                            Instant t = (Instant)row.get("数据时间");
                            if (!t.isBefore(start) && t.isBefore(end)) values.putIfAbsent(t,row.get(field));
                        }
                        if (page*200L>=batch.total()) break;
                        if (batch.rows().isEmpty()) throw new BusinessFault("QUERY_INVALID","原始记录不完整");
                    }
                    values.forEach((time,value)->data.add(time.toEpochMilli(),value));
                }
            }
            var result = data.result("raw".equals(query.value("detail")) ? 8192 : width*2);
            result.put("source",read>0?"archive":"native");
            return result;
        } finally { signalReads.release(); }
    }

    private Map<String, Object> buildSubsystemAnalysis(
            RequestIdentity who, List<String> ids, String subsystemRaw, String signalField, QueryWindow window) {
        String systemPath = DbcSystem.resolve(subsystemRaw).path();
        var collected = new ArrayList<>(telemetry.reportSignalSamples(who, systemPath, ids, window));
        var original = originalHistory();
        if (original != null) {
            Set<String> nativeIds =
                    collected.stream()
                            .map(row -> String.valueOf(row.getOrDefault("vehicleId", "")))
                            .collect(Collectors.toSet());
            List<String> fallbackIds = ids.stream().filter(id -> !nativeIds.contains(id)).toList();
            if (!fallbackIds.isEmpty()) {
                collected.addAll(original.signalSamples(who, systemPath, fallbackIds, window));
            }
        }
        var sampleQuality = SignalAnalysis.normalize(collected);

        Set<String> metaKeys = Set.of("_id", "vehicleId", "车牌号", "生产序号", "数据时间", "source");
        Set<String> availableFields = new LinkedHashSet<>();
        Map<String, List<Map<String, Object>>> numericSamples = new LinkedHashMap<>();
        Map<String, SignalStates> stateSamples = new LinkedHashMap<>();
        Map<String, SignalStates> numericStates = new HashMap<>();
        Set<String> coveredVehicles = new HashSet<>();
        int filteredTransientCount = 0;

        for (var row : collected) {
            String time = String.valueOf(row.getOrDefault("数据时间", ""));
            String vid = String.valueOf(row.getOrDefault("vehicleId", ""));
            coveredVehicles.add(vid);
            String plate = String.valueOf(row.getOrDefault("车牌号", vid));
            for (var entry : row.entrySet()) {
                String key = entry.getKey();
                if (metaKeys.contains(key) || entry.getValue() == null) continue;
                availableFields.add(key);
                Object val = entry.getValue();
                Double numeric = parseNumericValue(val);
                if (numeric != null) {
                    if (!Double.isFinite(numeric) || ReportDeepDiveHelper.isPhysicalOutlier(key, numeric)) {
                        filteredTransientCount++;
                        continue;
                    }
                    numericStates.computeIfAbsent(key, unused -> new SignalStates())
                            .add(vid, BigDecimal.valueOf(numeric).stripTrailingZeros().toPlainString());
                    numericSamples
                            .computeIfAbsent(key, ignored -> new ArrayList<>())
                            .add(
                                    Map.of(
                                            "time", time,
                                            "vehicleId", vid,
                                            "plateNo", plate,
                                            "value", round2(numeric)));
                } else {
                    String text = String.valueOf(val).trim();
                    if (!text.isEmpty() && !text.equals("—")) {
                        stateSamples.computeIfAbsent(key, unused -> new SignalStates()).add(vid, text);
                    }
                }
            }
        }

        List<Map<String, Object>> numericSignals = new ArrayList<>();
        for (var entry : numericSamples.entrySet()) {
            String fieldName = entry.getKey();
            var rawPts = entry.getValue();
            if (rawPts.isEmpty()) continue;
            var pts = rawPts;
            if (ReportDeepDiveHelper.isSpeedField(fieldName)) {
                Map<String, List<Map<String, Object>>> byVeh = new LinkedHashMap<>();
                for (var pt : rawPts) {
                    byVeh.computeIfAbsent(String.valueOf(pt.getOrDefault("vehicleId", "")), unused -> new ArrayList<>())
                            .add(pt);
                }
                List<Map<String, Object>> cleaned = new ArrayList<>(rawPts.size());
                for (var vPts : byVeh.values()) {
                    filteredTransientCount += ReportDeepDiveHelper.filterIsolatedSpikes(vPts, fieldName);
                    cleaned.addAll(vPts);
                }
                cleaned.sort(Comparator.comparing(pt -> Instant.parse(pt.get("time").toString())));
                pts = cleaned;
                entry.setValue(pts);
            }
            if (pts.isEmpty()) continue;
            double first = asDouble(pts.getFirst().get("value"));
            double last = asDouble(pts.getLast().get("value"));
            double min = Double.POSITIVE_INFINITY, max = Double.NEGATIVE_INFINITY, sum = 0;
            for (var pt : pts) {
                double v = asDouble(pt.get("value"));
                if (v < min) min = v;
                if (v > max) max = v;
                sum += v;
            }
            Map<String, Object> stat = new LinkedHashMap<>();
            stat.put("field", fieldName);
            stat.put("count", pts.size());
            stat.put("first", round2(first));
            stat.put("last", round2(last));
            stat.put("delta", round2(last - first));
            stat.put("min", round2(min));
            stat.put("max", round2(max));
            stat.put("avg", round2(sum / pts.size()));
            stat.put("range", round2(max - min));
            numericStates.get(fieldName).addStatistics(stat);
            numericSignals.add(stat);
        }
        numericSignals.sort(Comparator.comparingDouble((Map<String, Object> s) -> -Math.abs(asDouble(s.get("range")))));
        int seriesLimit = Math.min(16, numericSignals.size());
        for (int i = 0; i < seriesLimit; i++) {
            Map<String, Object> stat = numericSignals.get(i);
            String fieldName = String.valueOf(stat.get("field"));
            SignalAnalysis.attach(stat, numericSamples.get(fieldName));
            stat.put("series", ReportDeepDiveHelper.downsampleEnvelopeSeries(numericSamples.get(fieldName), 6, 120));
        }

        List<Map<String, Object>> stateSignals = new ArrayList<>();
        for (var entry : stateSamples.entrySet()) {
            Map<String, Object> stat = new LinkedHashMap<>();
            stat.put("field", entry.getKey());
            stat.put("count", entry.getValue().count);
            entry.getValue().addStatistics(stat);
            stateSignals.add(stat);
        }
        stateSignals.sort(Comparator.comparingInt((Map<String, Object> s) -> -asInt(s.get("transitions"))));

        String targetField =
                !signalField.isBlank()
                        ? signalField
                        : !numericSignals.isEmpty()
                                ? String.valueOf(numericSignals.getFirst().get("field"))
                                : !stateSignals.isEmpty()
                                        ? String.valueOf(stateSignals.getFirst().get("field"))
                                        : "";
        Map<String, Object> focused = new LinkedHashMap<>();
        focused.put("field", targetField);
        if (!targetField.isBlank()) {
            if (numericSamples.containsKey(targetField)) {
                focused.put("kind", "numeric");
                numericSignals.stream().filter(stat -> targetField.equals(stat.get("field")))
                        .filter(stat -> !stat.containsKey("vehicleMetrics")).findFirst()
                        .ifPresent(stat -> SignalAnalysis.attach(stat, numericSamples.get(targetField)));
                focused.put("points", ReportDeepDiveHelper.downsampleEnvelopeSeries(numericSamples.get(targetField), 6, 960));
                focused.put(
                        "stats",
                        numericSignals.stream()
                                .filter(s -> targetField.equals(s.get("field")))
                                .findFirst()
                                .orElse(Map.of()));
            } else {
                List<Map<String, Object>> timeline = new ArrayList<>();
                for (var row : collected) {
                    Object rawVal = row.get(targetField);
                    if (rawVal != null) {
                        timeline.add(
                                Map.of(
                                        "time", String.valueOf(row.getOrDefault("数据时间", "")),
                                        "vehicleId", String.valueOf(row.getOrDefault("vehicleId", "")),
                                        "plateNo", String.valueOf(row.getOrDefault("车牌号", "")),
                                        "value", String.valueOf(rawVal)));
                    }
                }
                focused.put("kind", "state");
                focused.put("points", timeline);
                focused.put(
                        "stats",
                        stateSignals.stream()
                                .filter(s -> targetField.equals(s.get("field")))
                                .findFirst()
                                .orElse(Map.of()));
            }
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("system", systemPath);
        result.put("sampleQuality", sampleQuality);
        result.put("sampleCount", collected.size());
        result.put("sampledVehicleCount", coveredVehicles.size());
        result.put("targetVehicleCount", ids.size());
        result.put("filteredTransientCount", filteredTransientCount);
        result.put("availableFields", List.copyOf(availableFields));
        result.put("numericSignals", numericSignals.size() > 16 ? numericSignals.subList(0, 16) : numericSignals);
        result.put("stateSignals", stateSignals.size() > 16 ? stateSignals.subList(0, 16) : stateSignals);
        result.put("focusedSignal", focused);
        return result;
    }

    private static final class SignalStates {
        private final Map<String, Long> counts = new LinkedHashMap<>();
        private final Map<String, String> previousByVehicle = new HashMap<>();
        private int count;
        private int transitions;

        private void add(String vehicle, String value) {
            count++;
            counts.merge(value, 1L, Long::sum);
            String previous = previousByVehicle.put(vehicle, value);
            if (previous != null && !previous.equals(value)) transitions++;
        }

        private void addStatistics(Map<String, Object> stat) {
            stat.put("distinctCount", counts.size());
            stat.put("transitions", transitions);
            stat.put("topValues", counts.entrySet().stream()
                    .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                    .limit(5)
                    .map(entry -> Map.<String, Object>of("value", entry.getKey(), "count", entry.getValue()))
                    .toList());
        }
    }

    private Double parseNumericValue(Object val) {
        if (val instanceof Number number) return number.doubleValue();
        if (val instanceof String text) {
            String trimmed = text.trim();
            if (trimmed.matches("^-?\\d+(\\.\\d+)?$")) {
                try {
                    return Double.parseDouble(trimmed);
                } catch (NumberFormatException ignored) {
                    return null;
                }
            }
        }
        return null;
    }

    private Set<String> parseVehicleIds(BusinessQueryBo query) {
        String multi = query.value("vehicleIds");
        if (multi.isBlank()) return Set.of();
        Set<String> set = new LinkedHashSet<>();
        for (String part : multi.split(",")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) set.add(trimmed);
        }
        return set;
    }

    private List<Map<String, Object>> buildHourlyProfile(
            List<Map<String, Object>> telemetryRows, List<Map<String, Object>> alarmRows) {
        Map<Integer, Map<String, Object>> teleByHour = new HashMap<>();
        for (var row : telemetryRows) {
            int bjHour = (asInt(row.get("utc_hour")) + 8) % 24;
            teleByHour.put(bjHour, row);
        }
        Map<Integer, Map<String, Object>> alarmByHour = new HashMap<>();
        for (var row : alarmRows) {
            int bjHour = (asInt(row.get("utc_hour")) + 8) % 24;
            alarmByHour.put(bjHour, row);
        }
        List<Map<String, Object>> hours = new ArrayList<>(24);
        for (int hour = 0; hour < 24; hour++) {
            var t = teleByHour.getOrDefault(hour, Map.of());
            var a = alarmByHour.getOrDefault(hour, Map.of());
            var item = new LinkedHashMap<String, Object>();
            item.put("hour", hour);
            item.put("label", String.format(Locale.ROOT, "%02d:00", hour));
            item.put("points", asLong(t.get("points")));
            item.put("avgSpeed", round2(asDouble(t.get("avg_speed"))));
            item.put("maxSpeed", round2(asDouble(t.get("max_speed"))));
            item.put("alarms", asLong(a.get("alarmCount")));
            item.put("faults", asLong(a.get("faultCount")));
            hours.add(item);
        }
        return hours;
    }

    private List<Map<String, Object>> buildVehicleRanking(
            Map<String, Map<String, Object>> vehicles,
            Map<String, Double> mileages,
            List<Map<String, Object>> telemetryRows,
            List<Map<String, Object>> alarmRows) {
        Map<String, Map<String, Object>> teleMap = new HashMap<>();
        for (var row : telemetryRows) teleMap.put(String.valueOf(row.get("vehicleId")), row);
        Map<String, Map<String, Object>> alarmMap = new HashMap<>();
        for (var row : alarmRows) alarmMap.put(String.valueOf(row.get("vehicleId")), row);

        List<Map<String, Object>> ranking = new ArrayList<>();
        for (var entry : vehicles.entrySet()) {
            String vid = entry.getKey();
            var asset = entry.getValue();
            var t = teleMap.getOrDefault(vid, Map.of());
            var a = alarmMap.getOrDefault(vid, Map.of());
            long points = asLong(t.get("points"));
            long overspeed = asLong(t.get("overspeed_points"));
            double overspeedPct = points > 0 ? round2(100.0 * overspeed / points) : 0.0;
            long l3 = asLong(a.get("level3"));
            long l2 = asLong(a.get("level2"));
            long l1 = asLong(a.get("level1"));
            long unprocessed = asLong(a.get("unprocessedAlarms"));
            int score = computeHealthScore(1, l3, l2, l1, unprocessed, overspeedPct);

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("vehicleId", vid);
            item.put("plateNo", String.valueOf(asset.getOrDefault("车牌号", vid)));
            item.put("group", String.valueOf(asset.getOrDefault("组织名称", "")));
            item.put("mileage", round2(mileages.getOrDefault(vid, 0.0)));
            item.put("points", points);
            item.put("avgSpeed", round2(asDouble(t.get("moving_avg_speed"))));
            item.put("maxSpeed", round2(asDouble(t.get("max_speed"))));
            item.put("avgSoc", t.get("avg_soc") == null ? null : round2(asDouble(t.get("avg_soc"))));
            item.put("alarms", asLong(a.get("totalAlarms")));
            item.put("faults", asLong(a.get("totalFaults")));
            item.put("unprocessed", unprocessed);
            item.put("healthScore", score);
            item.put("healthGrade", healthGrade(score));
            ranking.add(item);
        }
        ranking.sort(
                Comparator.comparingInt((Map<String, Object> r) -> asInt(r.get("healthScore")))
                        .thenComparing(r -> -asLong(r.get("faults")))
                        .thenComparing(r -> -asDouble(r.get("mileage"))));
        return ranking.size() > 15 ? ranking.subList(0, 15) : ranking;
    }

    private Map<String, Object> buildForecast(
            NavigableMap<LocalDate, Double> comparableDays,
            LocalDate completedThrough,
            LocalDate anchorDate,
            List<Map<String, Object>> dailyAlarms,
            List<Map<String, Object>> hourlyProfile,
            List<Map<String, Object>> vehicleRanking,
            Map<String, Object> summary) {
        double alarmTrendDeltaPct = 0.0;
        if (dailyAlarms.size() >= 2) {
            int mid = dailyAlarms.size() / 2;
            double firstHalf = dailyAlarms.subList(0, mid).stream().mapToLong(r -> asLong(r.get("alarms"))).average().orElse(0);
            double secondHalf = dailyAlarms.subList(mid, dailyAlarms.size()).stream().mapToLong(r -> asLong(r.get("alarms"))).average().orElse(0);
            if (firstHalf > 0) alarmTrendDeltaPct = round2(((secondHalf - firstHalf) / firstHalf) * 100.0);
        }

        var peakHourRow =
                hourlyProfile.stream()
                        .max(Comparator.comparingLong((Map<String, Object> h) -> asLong(h.get("alarms")))
                                .thenComparingLong(h -> asLong(h.get("points"))))
                        .orElse(Map.of("label", "—", "alarms", 0L));
        int score = asInt(summary.get("healthScore"));
        long unprocessed = asLong(summary.get("unprocessedAlarms"));
        String riskLevel = (score < 70 || unprocessed >= 10 || alarmTrendDeltaPct > 30) ? "高风险" : (score < 88 || unprocessed > 0) ? "中风险" : "低风险";

        List<String> highRiskVehicles =
                vehicleRanking.stream()
                        .filter(v -> asInt(v.get("healthScore")) < 85 || asLong(v.get("faults")) > 0)
                        .limit(5)
                        .map(v -> String.valueOf(v.get("plateNo")))
                        .toList();

        Map<String, Object> forecast = new LinkedHashMap<>();
        forecast.putAll(MileageForecast.evaluate(comparableDays, completedThrough, anchorDate));
        forecast.put("dailyAvgMileage", round2(comparableDays.values().stream()
                .mapToDouble(Double::doubleValue).average().orElse(0)));
        forecast.put("alarmTrendDeltaPct", alarmTrendDeltaPct);
        forecast.put("peakRiskHour", asLong(peakHourRow.get("alarms")) > 0 ? peakHourRow.get("label") : "—");
        forecast.put("peakRiskHourAlarms", asLong(peakHourRow.get("alarms")));
        forecast.put("riskLevel", riskLevel);
        forecast.put("highRiskVehicles", highRiskVehicles);
        return forecast;
    }

    private int computeHealthScore(
            int vehicleCount, long l3, long l2, long l1, long unprocessed, double overspeedRate) {
        double scale = Math.max(1.0, vehicleCount * 0.65);
        double penalty = (l3 * 14.0 + l2 * 7.0 + l1 * 2.5 + unprocessed * 3.0) / scale + overspeedRate * 0.45;
        return (int) Math.max(20, Math.min(100, Math.round(100.0 - penalty)));
    }

    private String healthGrade(int score) {
        return score >= 90 ? "A" : score >= 78 ? "B" : score >= 62 ? "C" : "D";
    }

    private int asInt(Object value) {
        return value instanceof Number number ? number.intValue() : 0;
    }

    private void populateInsights(
            Map<String, Object> profile,
            Map<String, Object> summary,
            List<Map<String, Object>> faultCodes,
            int vehicleCount) {
        List<String> highlights = new ArrayList<>();
        List<String> suggestions = new ArrayList<>();
        double totalMileage = asDouble(summary.get("totalMileage"));
        long totalPoints = asLong(summary.get("totalPoints"));
        long gpsPoints = asLong(summary.get("gpsPoints"));
        long totalAlarms = asLong(summary.get("totalAlarms"));
        long totalFaults = asLong(summary.get("totalFaults"));
        long unprocessed = asLong(summary.get("unprocessedAlarms"));
        double maxSpeed = asDouble(summary.get("maxSpeed"));
        double movingAvg = asDouble(summary.get("movingAvgSpeed"));

        highlights.add(
                String.format(
                        Locale.ROOT,
                        "统计范围覆盖 %d 辆授权车辆，累计记录运行/遥测采样 %d 条，行驶里程 %.2f km。",
                        vehicleCount,
                        totalPoints,
                        totalMileage));
        if (totalPoints > 0 || totalMileage > 0) {
            if (movingAvg > 0 || maxSpeed > 0) {
                highlights.add(
                        String.format(
                                Locale.ROOT,
                                "行驶工况平均车速 %.2f km/h，最高车速 %.2f km/h。",
                                movingAvg,
                                maxSpeed));
            }
            if (gpsPoints == 0) {
                highlights.add("当前区间缺少有效 GPS 定位坐标，仅轨迹回放与 GPS 里程受限，运行工况、车速里程及 CAN 信号分析不受影响。");
            }
        } else {
            highlights.add("当前数据库时间窗口内暂无运行遥测或 CAN 采样点。");
        }
        highlights.add(
                String.format(
                        Locale.ROOT,
                        "区间内累计触发报警事件 %d 次（其中含故障码事件 %d 次，尚有 %d 条待处理）。",
                        totalAlarms,
                        totalFaults,
                        unprocessed));

        if (!faultCodes.isEmpty()) {
            var top = faultCodes.getFirst();
            highlights.add(
                    String.format(
                            Locale.ROOT,
                            "最高频故障码为 %s（%s），累计发生 %d 次，持续 %d 秒。",
                            top.get("faultCode"),
                            top.get("eventType") == null ? "未分类" : top.get("eventType"),
                            asLong(top.get("occurrences")),
                            asLong(top.get("durationSeconds"))));
            suggestions.add("建议优先排查高频故障码 " + top.get("faultCode") + " 对应的子系统与协议字典解释。");
        }
        if (unprocessed > 0) {
            suggestions.add("仍有 " + unprocessed + " 条未处理报警/故障事件，建议前往「报警管理」核查并闭环处置。");
        }
        if (maxSpeed >= 80) {
            suggestions.add(String.format(Locale.ROOT, "区间峰值车速达到 %.1f km/h，建议关注高速运行路段与驾驶评分变化。", maxSpeed));
        }
        if (gpsPoints == 0 && (totalPoints > 0 || totalMileage > 0)) {
            suggestions.add("如需查看地图轨迹回放或基于 GPS 的里程核算，请核对车载定位天线及定位上报状态。");
        }
        if (suggestions.isEmpty()) {
            suggestions.add("当前统计区间内车辆运行平稳，未发现突出故障或超速风险。");
        }
        profile.put("highlights", highlights);
        profile.put("suggestions", suggestions);
    }

    private long asLong(Object value) {
        return value instanceof Number number ? number.longValue() : 0L;
    }

    private double asDouble(Object value) {
        return value instanceof Number number ? number.doubleValue() : 0.0;
    }

    private double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private Map<String, Map<String, Object>> visibleVehicles(
            RequestIdentity who, BusinessQueryBo query) {
        var core = fleet.search(who.tenantId(), who.deptId(), "", "", 5001, 0);
        if (core.size() > 5000) throw new BusinessFault("QUERY_TOO_LARGE", "报表最多5000辆车，请筛选车辆范围");
        var rows =
                assets.metadata(
                        who.tenantId(), who.deptId(), core.stream().map(Vehicle::id).toList());
        var requestedIds = parseVehicleIds(query);
        String singleId = query.value("vehicleId");
        var vehicles = new LinkedHashMap<String, Map<String, Object>>();
        for (var row : rows) {
            String vid = String.valueOf(row.get("vehicleId"));
            boolean idMatched =
                    requestedIds.isEmpty()
                            ? (singleId.isEmpty() || singleId.equals(vid))
                            : requestedIds.contains(vid);
            if (matches(row, query.filters()) && idMatched) vehicles.put(vid, row);
        }
        return vehicles;
    }

    /** 资产资料一次批量投影，计算集有界，图片和无关机务字段不进入报表内存。 */
    private ReportData load(RequestIdentity who, BusinessQueryBo query) {
        var core = fleet.search(who.tenantId(), who.deptId(), "", "", 5001, 0);
        if (core.size() > 5000) throw new BusinessFault("QUERY_TOO_LARGE", "报表最多5000辆车，请筛选车辆范围");
        var rows =
                assets.metadata(
                        who.tenantId(), who.deptId(), core.stream().map(Vehicle::id).toList());
        var vehicles = new LinkedHashMap<String, Map<String, Object>>();
        for (var row : rows)
            if (matches(row, query.filters())
                    && (query.value("vehicleId").isEmpty()
                            || query.value("vehicleId").equals(row.get("vehicleId"))))
                vehicles.put(String.valueOf(row.get("vehicleId")), row);
        var points =
                telemetry.facts(who, query).stream()
                        .filter(point -> vehicles.containsKey(point.vehicleId()))
                        .toList();
        return new ReportData(points, vehicles);
    }

    /** 请求内的不可变上下文，不向Controller暴露服务内部类型或保存共享可变状态。 */
    private record ReportData(
            List<TelemetrySample> points, Map<String, Map<String, Object>> vehicles) {}

    /** 日/月/汇总粒度由同一时间分组函数控制，表格与评分使用相同边界。 */
    private String period(Instant at, BusinessQueryBo query) {
        if (query.value("统计方式").equals("汇总")) return "汇总";
        if (query.value("统计方式").equals("月")) return YearMonth.from(at.atZone(ZONE)).toString();
        return at.atZone(ZONE).toLocalDate().toString();
    }

    /** 完整33列能耗投影，未知计数器保持空值；GPS方案仅累计有观测覆盖的相邻距离。 */
    private Map<String, Object> daily(
            List<TelemetrySample> points, Map<String, Object> asset, BusinessQueryBo query) {
        var row = new LinkedHashMap<>(asset);
        var totals = TelemetryTotals.calculate(points);
        var valid = points.stream().filter(point -> point.valid() && !point.drift()).toList();
        if ("GPS里程".equals(asset.get("里程方案"))) {
            totals.mileage = BigDecimal.ZERO;
            var gpsValid = valid.stream()
                    .filter(p -> Double.isFinite(p.longitude()) && Double.isFinite(p.latitude()))
                    .toList();
            totals.hasMileage = gpsValid.size() > 1;
            for (int index = 1; index < gpsValid.size(); index++) {
                var a = gpsValid.get(index - 1);
                var b = gpsValid.get(index);
                if (Duration.between(a.recordedAt(), b.recordedAt()).toSeconds() <= 300)
                    totals.mileage =
                            totals.mileage.add(
                                    BigDecimal.valueOf(
                                            FenceGeometry.distance(
                                                            new FenceGeometry.Point(
                                                                    a.longitude(), a.latitude()),
                                                            new FenceGeometry.Point(
                                                                    b.longitude(), b.latitude()),
                                                            true)
                                                    / 1000));
            }
        }
        var first = points.getFirst();
        var last = points.getLast();
        row.put("日期", period(first.recordedAt(), query));
        row.put("行驶里程(km)", totals.hasMileage ? totals.mileage : null);
        row.put("里程(km)", row.get("行驶里程(km)"));
        row.put("总里程(km)", row.get("行驶里程(km)"));
        row.put("当日已行驶里程(km)", row.get("行驶里程(km)"));
        row.put("里程计算方式", asset.get("里程方案") == null ? "仪表里程" : asset.get("里程方案"));
        row.put("行驶时长(分钟)", totals.drivingMinutes);
        row.put("运行时长", duration(Math.round(totals.drivingMinutes * 60)));
        row.put("运行时长(h)", totals.drivingMinutes / 60);
        row.put("驻车总时长(分钟)", totals.parkingMinutes);
        row.put("停车时长", duration(Math.round(totals.parkingMinutes * 60)));
        var window = QueryWindow.from(query.filters());
        long missing =
                Math.round(
                        Duration.between(window.from(), window.to()).toSeconds()
                                - (totals.drivingMinutes + totals.parkingMinutes) * 60);
        row.put("离线时长", duration(Math.max(0, missing)));
        row.put("行车空调时长(分钟)", totals.drivingAcMinutes);
        row.put("驻车空调时长(分钟)", totals.parkingAcMinutes);
        row.put("空调开启时长(分钟)", totals.drivingAcMinutes + totals.parkingAcMinutes);
        row.put("总能耗(kWh)", totals.hasEnergy ? totals.consumed : null);
        row.put("百公里能耗(kWh/100km)", totals.energyPer100());
        row.put("充电量(kWh)", totals.hasCharge ? totals.charged : null);
        row.put("充电时长(分钟)", chargingMinutes(points));
        row.put("空调能耗(kWh)", totals.hasAcEnergy ? totals.acEnergy : null);
        row.put(
                "占总能耗比例(%)",
                totals.hasAcEnergy && totals.hasEnergy && totals.consumed.signum() > 0
                        ? totals.acEnergy
                                .multiply(BigDecimal.valueOf(100))
                                .divide(totals.consumed, 2, RoundingMode.HALF_UP)
                        : null);
        row.put("出车前SOC(%)", first.soc());
        row.put("收车后SOC(%)", last.soc());
        row.put(
                "平均车速(km/h)",
                totals.drivingMinutes + totals.parkingMinutes > 0 ? totals.averageSpeed : null);
        row.put("平均速度(km/h)", row.get("平均车速(km/h)"));
        row.put("最后车速(km/h)", last.speed());
        row.put("最高车速(km/h)", points.stream().mapToDouble(TelemetrySample::speed).max().orElse(0));
        gear(row, "档位整体情况", totals.dCount, totals.lCount);
        gear(row, "起步阶段档位统计", totals.startDCount, totals.startLCount);
        row.put("50 < 车速 < 55(km/h)", totals.speed50Count);
        row.put("车速 ≥ 55(km/h)", totals.speed55Count);
        row.put(
                "总运行和起步阶段L档占比大于50%(×)",
                totals.lCount > totals.dCount && totals.startLCount > totals.startDCount
                        ? "×"
                        : "");
        row.put("全天停车怠速统计:5≤怠速时长<10(分钟):怠速次数", totals.idleFiveCount);
        row.put("全天停车怠速统计:5≤怠速时长<10(分钟):怠速时长(分钟)", totals.idleFiveMinutes);
        row.put("全天停车怠速统计:怠速时长≥10(分钟):怠速次数", totals.idleTenCount);
        row.put("全天停车怠速统计:怠速时长≥10(分钟):怠速时长(分钟)", totals.idleTenMinutes);
        row.put("制动总次数", totals.brakeCount);
        row.put("加速踏板深度50以上次数", totals.pedalCount);
        var gpsValidLast =
                valid.isEmpty()
                        ? null
                        : valid.getLast();
        row.put("最后GPS时间", gpsValidLast == null ? null : gpsValidLast.recordedAt());
        row.put("最后上线时间", last.recordedAt());
        row.put(
                "最后地理位置",
                gpsValidLast != null
                                && Double.isFinite(gpsValidLast.longitude())
                                && Double.isFinite(gpsValidLast.latitude())
                        ? gpsValidLast.longitude() + "," + gpsValidLast.latitude()
                        : null);
        applyOperationalOriginalAliases(row, null);
        return row;
    }

    /** 报警统计每车一行，各类型计数和百公里次数均来自同一事件集；已绑定原平台实车自动补齐统计行。 */
    public BusinessPageVo alarmStatistics(RequestIdentity who, BusinessQueryBo query) {
        var events = alarms.facts(who, query);
        var data = load(who, query);
        var groups =
                events.stream()
                        .collect(
                                Collectors.groupingBy(
                                        row -> String.valueOf(row.get("vehicleId")),
                                        LinkedHashMap::new,
                                        Collectors.toList()));
        var points =
                data.points().stream().collect(Collectors.groupingBy(TelemetrySample::vehicleId));
        var rows = new ArrayList<Map<String, Object>>();
        var coveredVehicles = new HashSet<String>();
        Map<String, Long> types = new TreeMap<>(), trend = new TreeMap<>();
        long totalAlarmCount = events.size();
        for (var entry : groups.entrySet()) {
            var asset = data.vehicles().get(entry.getKey());
            if (asset == null) continue;
            coveredVehicles.add(entry.getKey());
            var row = new LinkedHashMap<>(asset);
            row.put("所属组织", asset.get("组织名称"));
            var totals = TelemetryTotals.calculate(points.getOrDefault(entry.getKey(), List.of()));
            var counts = counts(entry.getValue());
            BigDecimal totalKm = totals.hasMileage ? totals.mileage : null;
            row.putAll(counts);
            for (var c : counts.entrySet()) {
                row.put(c.getKey() + "次数", c.getValue());
                row.put(c.getKey() + "百公里次数", rate(c.getValue(), totalKm));
            }
            row.put("报警次数", entry.getValue().size());
            row.put("报警总数", entry.getValue().size());
            row.put("总里程(km)", totalKm);
            row.put("百公里报警次数", rate(entry.getValue().size(), totalKm));
            rows.add(row);
        }
        for (var event : events) {
            types.merge(String.valueOf(event.get("报警类型")), 1L, Long::sum);
            trend.merge(
                    ((Instant) event.get("报警开始时间")).atZone(ZONE).toLocalDate().toString(),
                    1L,
                    Long::sum);
        }
        var original = originalHistory();
        if (original != null) {
            List<String> missingIds = data.vehicles().keySet().stream()
                    .filter(id -> !coveredVehicles.contains(id))
                    .toList();
            if (!missingIds.isEmpty()) {
                QueryWindow window = QueryWindow.from(query.filters());
                String alarmTypeFilter = query.value("报警类型");
                var statFacts = original.dailyFactsBatch(who, List.of("alarm-stat"), missingIds, window);
                var energyFacts = original.dailyFactsBatch(who, List.of("energy"), missingIds, window);
                Map<String, BigDecimal> energyMileageByVehicle = new HashMap<>();
                for (var ef : energyFacts) {
                    if (ef.values().get("mileage") != null) {
                        energyMileageByVehicle.merge(ef.vehicleId(), BigDecimal.valueOf(Math.max(0.0, parseNum(ef.values().get("mileage")))), BigDecimal::add);
                    }
                }
                Map<String, List<OriginalHistoryService.KindDaily>> byVehicle = new LinkedHashMap<>();
                for (var sf : statFacts) {
                    byVehicle.computeIfAbsent(sf.vehicleId(), unused -> new ArrayList<>()).add(sf);
                }
                for (var entry : byVehicle.entrySet()) {
                    var asset = data.vehicles().get(entry.getKey());
                    if (asset == null) continue;
                    var perType = new LinkedHashMap<String, Long>();
                    for (String t : ALARM_TYPES) perType.put(t, 0L);
                    long vAlarms = 0L;
                    BigDecimal vMileage = BigDecimal.ZERO;
                    boolean hasMileage = false;
                    for (var sf : entry.getValue()) {
                        var v = sf.values();
                        if (!alarmTypeFilter.isEmpty() && extractAlarmStatTypes(v).keySet().stream().noneMatch(t -> t.contains(alarmTypeFilter))) {
                            continue;
                        }
                        long dayCnt = Math.max(0L, Math.round(parseNum(v.get("totalCount"))));
                        vAlarms += dayCnt;
                        if (v.get("mileage") != null) {
                            hasMileage = true;
                            vMileage = vMileage.add(BigDecimal.valueOf(Math.max(0.0, parseNum(v.get("mileage")))));
                        }
                        var dayTypes = extractAlarmStatTypes(v);
                        long dayMatchedCnt = 0L;
                        for (var tc : dayTypes.entrySet()) {
                            perType.merge(tc.getKey(), tc.getValue(), Long::sum);
                            types.merge(tc.getKey(), tc.getValue(), Long::sum);
                            dayMatchedCnt += tc.getValue();
                        }
                        long trendAdd = dayCnt > 0 ? dayCnt : dayMatchedCnt;
                        if (trendAdd > 0) trend.merge(sf.date().toString(), trendAdd, Long::sum);
                    }
                    if (!alarmTypeFilter.isEmpty() && vAlarms == 0) continue;
                    if (!hasMileage && energyMileageByVehicle.containsKey(entry.getKey())) {
                        vMileage = energyMileageByVehicle.get(entry.getKey());
                        hasMileage = true;
                    }
                    BigDecimal finalKm = hasMileage ? vMileage.setScale(2, RoundingMode.HALF_UP) : null;
                    var row = new LinkedHashMap<>(asset);
                    row.put("所属组织", asset.get("组织名称"));
                    row.putAll(perType);
                    for (var c : perType.entrySet()) {
                        row.put(c.getKey() + "次数", c.getValue());
                        row.put(c.getKey() + "百公里次数", rate(c.getValue(), finalKm));
                    }
                    row.put("报警次数", vAlarms);
                    row.put("报警总数", vAlarms);
                    row.put("总里程(km)", finalKm);
                    row.put("百公里报警次数", rate(vAlarms, finalKm));
                    row.put("source", "ORIGINAL_GBOS");
                    rows.add(row);
                    totalAlarmCount += vAlarms;
                }
            }
        }
        rows.sort(Comparator.comparingLong(row -> -((Number) row.get("报警次数")).longValue()));
        var page = telemetry.page(rows, query);
        return new BusinessPageVo(
                page.rows(),
                page.total(),
                page.page(),
                page.pageSize(),
                Map.of(
                        "types",
                        series(types),
                        "trend",
                        series(trend),
                        "top10",
                        rows.stream().limit(10).toList(),
                        "alarmCount",
                        totalAlarmCount));
    }

    /** v1评分按事件而非采样帧扣分，采样频率变化不会改变同一批报警的评分。 */
    private void score(Map<String, Object> row, List<Map<String, Object>> events) {
        var counts = counts(events);
        row.putAll(counts);
        row.put("报警总次数", events.size());
        row.put("百公里报警次数", rate(events.size(), row.get("行驶里程(km)")));
        int speed = penalty(counts, 2, "超速报警", "超速报警(平台)", "路段超速报警");
        int operation = penalty(counts, 3, "急加速报警", "急减速报警", "急转弯报警");
        int region = penalty(counts, 5, "进入围栏报警", "离开围栏报警", "线路偏离报警", "围栏超速", "进线路报警", "出线路报警");
        int adas =
                penalty(
                        counts,
                        5,
                        "前向碰撞报警",
                        "车道偏离报警",
                        "车距过近报警",
                        "行人碰撞报警",
                        "频繁变道报警",
                        "道路标识超限报警",
                        "障碍物报警");
        int dsm = penalty(counts, 10, "疲劳驾驶", "疲劳驾驶(平台)");
        int total = Math.max(0, 100 - speed - operation - region - adas - dsm);
        row.put("车速控制", Math.max(0, 100 - speed));
        row.put("规范操作", Math.max(0, 100 - operation));
        row.put("区域路线限制", Math.max(0, 100 - region));
        row.put("ADAS: 高级驾驶辅助系统", Math.max(0, 100 - adas));
        row.put("DSM: 驾驶员状态监测系统", Math.max(0, 100 - dsm));
        row.put("评分算法", "gbos2-policy-v1");
        row.put("总评分", total);
        row.put("评分等级", total >= 90 ? "A" : total >= 75 ? "B" : total >= 60 ? "C" : "D");
    }

    /** 类型计数保留未知类型，总数不依赖前端是否有该类型的展示列。 */
    private Map<String, Long> counts(List<Map<String, Object>> events) {
        var counts = new LinkedHashMap<String, Long>();
        for (String type : ALARM_TYPES) counts.put(type, 0L);
        for (var event : events) counts.merge(String.valueOf(event.get("报警类型")), 1L, Long::sum);
        return counts;
    }

    /** 分类维度按固定公开v1权重扣分；不是原站私有评分公式的推测。 */
    private int penalty(Map<String, Long> counts, int weight, String... types) {
        long count = 0;
        for (String type : types) count += counts.getOrDefault(type, 0L);
        return (int) Math.min(100, count * weight);
    }

    /** 里程未知或为零时，百公里比率保持未知，避免除零和伪造零次。 */
    private BigDecimal rate(long count, Object mileage) {
        if (!(mileage instanceof Number number)) return null;
        var km = new BigDecimal(number.toString());
        return km.signum() == 0
                ? null
                : BigDecimal.valueOf(count * 100).divide(km, 4, RoundingMode.HALF_UP);
    }

    /** 离线统计读取全时段最后有效定位，昨天上报的车不会被误标为从未上线。 */
    private BusinessPageVo offline(RequestIdentity who, BusinessQueryBo query) {
        var first = monitoring.query(who, new BusinessQueryBo(1, 200, Map.of()));
        var snapshots = new ArrayList<>(first.rows());
        for (int page = 2; (page - 1L) * 200 < first.total(); page++)
            snapshots.addAll(
                    monitoring.query(who, new BusinessQueryBo(page, 200, Map.of())).rows());
        var metadata =
                assets
                        .metadata(
                                who.tenantId(),
                                who.deptId(),
                                snapshots.stream()
                                        .map(row -> String.valueOf(row.get("id")))
                                        .toList())
                        .stream()
                        .collect(
                                Collectors.toMap(
                                        row -> String.valueOf(row.get("vehicleId")), row -> row));
        var original = originalHistory();
        Map<String, Map<String, Object>> sourceOfflineByVehicle = new HashMap<>();
        if (original != null) {
            LocalDate todayDate = LocalDate.now(ZONE);
            for (var item : original.sourceFacts(
                    who,
                    "source-offline",
                    snapshots.stream().map(row -> String.valueOf(row.get("id"))).toList(),
                    todayDate.minusDays(7),
                    todayDate)) {
                sourceOfflineByVehicle.putIfAbsent(item.vehicleId(), item.values());
            }
        }
        var rows = new ArrayList<Map<String, Object>>();
        for (var snapshot : snapshots) {
            String id = String.valueOf(snapshot.get("id"));
            if (!query.value("vehicleId").isEmpty() && !query.value("vehicleId").equals(id))
                continue;
            var row = new LinkedHashMap<String, Object>(metadata.getOrDefault(id, Map.of()));
            row.put("所属组织", row.get("组织名称"));
            if (!matches(row, query.filters())) continue;
            Object at = snapshot.get("recordedAt");
            var orig = at == null ? sourceOfflineByVehicle.get(id) : null;
            Long seconds =
                    at instanceof Instant instant
                            ? Math.max(0, Duration.between(instant, Instant.now()).toSeconds())
                            : orig == null ? null : parseDurationSeconds(Objects.toString(orig.get("离线时长"), ""));
            String days = query.value("离线天数");
            if (!days.isEmpty()
                    && (seconds == null
                            || seconds < Long.parseLong(days.replace("天以上", "")) * 86400)) continue;
            if (orig != null) {
                row.put("终端号", orig.getOrDefault("终端号", row.get("终端号")));
                row.put("生产序号", orig.getOrDefault("生产序号", row.get("生产序号")));
                row.put("能源类型", orig.getOrDefault("能源类型", row.get("能源类型")));
                row.put("车型", orig.getOrDefault("车型", row.get("车型")));
                row.put("状态", "离线");
                row.put("最后GPS时间", orig.get("最后GPS时间"));
                row.put("离线时长", orig.get("离线时长"));
                row.put("最后地理位置", orig.get("最后地理位置"));
                row.put("source", "ORIGINAL_GBOS");
            } else {
                row.put("状态", snapshot.get("status"));
                row.put("最后GPS时间", at);
                row.put("离线时长", seconds == null ? null : duration(seconds));
                row.put(
                        "最后地理位置",
                        snapshot.get("longitude") == null
                                ? null
                                : snapshot.get("longitude") + "," + snapshot.get("latitude"));
            }
            rows.add(row);
        }
        return telemetry.page(rows, query);
    }

    /** 空调温度按实际时刻输出，不用温度零值替代缺失传感器数据。 */
    private BusinessPageVo temperatures(ReportData data, BusinessQueryBo query) {
        var rows = new ArrayList<Map<String, Object>>();
        for (var point : data.points()) {
            var row = new LinkedHashMap<>(data.vehicles().get(point.vehicleId()));
            row.put("_id", point.vehicleId() + "|" + point.eventKey());
            row.put("数据时间", point.recordedAt());
            row.put("设定温度(℃)", point.setTemperature());
            row.put("车内温度(℃)", point.cabinTemperature());
            row.put("蒸发器温度(℃)", point.signals().get("evaporatorTemperature"));
            row.put("压缩机状态", point.acOn() ? "开启" : "关闭");
            row.put("空调模式", point.signals().get("acMode"));
            rows.add(row);
        }
        return telemetry.page(rows, query);
    }

    /** 连续计数器增长合并为充电记录；跨失联区间仅保留已知电量，不编造起止时刻。 */
    private BusinessPageVo charges(RequestIdentity who, ReportData data, BusinessQueryBo query) {
        var rows = new ArrayList<Map<String, Object>>();
        Set<String> nativeVehicles = new HashSet<>();
        for (var group :
                data.points().stream()
                        .collect(Collectors.groupingBy(TelemetrySample::vehicleId))
                        .values()) {
            nativeVehicles.add(group.getFirst().vehicleId());
            TelemetrySample start = null, last = null;
            BigDecimal amount = BigDecimal.ZERO;
            for (var point : group) {
                long gap =
                        last == null
                                ? 0
                                : Duration.between(last.recordedAt(), point.recordedAt())
                                        .toSeconds();
                boolean increased =
                        last != null
                                && last.chargedKwh() != null
                                && point.chargedKwh() != null
                                && point.chargedKwh().compareTo(last.chargedKwh()) > 0;
                if (increased && gap > 0 && gap <= 300) {
                    if (start == null) start = last;
                    amount = amount.add(point.chargedKwh().subtract(last.chargedKwh()));
                } else {
                    if (start != null) {
                        rows.add(
                                charge(
                                        start,
                                        last,
                                        amount,
                                        data.vehicles().get(point.vehicleId()),
                                        false));
                        start = null;
                        amount = BigDecimal.ZERO;
                    }
                    if (increased && gap > 300)
                        rows.add(
                                charge(
                                        last,
                                        point,
                                        point.chargedKwh().subtract(last.chargedKwh()),
                                        data.vehicles().get(point.vehicleId()),
                                        true));
                }
                last = point;
            }
            if (start != null)
                rows.add(
                        charge(start, last, amount, data.vehicles().get(start.vehicleId()), false));
        }
        var original = originalHistory();
        if (original != null) {
            List<String> missingIds = data.vehicles().keySet().stream()
                    .filter(id -> !nativeVehicles.contains(id))
                    .toList();
            if (!missingIds.isEmpty()) {
                for (var fact : original.dailyFactsBatch(who, List.of("charge"), missingIds, QueryWindow.from(query.filters()))) {
                    var asset = data.vehicles().get(fact.vehicleId());
                    if (asset == null) continue;
                    var v = fact.values();
                    var row = new LinkedHashMap<String, Object>(asset);
                    String org = Objects.toString(v.get("deptName"), Objects.toString(asset.get("组织名称"), ""));
                    String vin = Objects.toString(v.get("vinCode"), Objects.toString(asset.get("VIN码"), ""));
                    row.put("_id", "orig-charge|" + fact.vehicleId() + "|" + fact.date() + "|" + fact.ordinal());
                    row.put("国家", v.getOrDefault("country", ""));
                    row.put("所属组织", org);
                    row.put("组织名称", org);
                    row.put("时区", v.getOrDefault("timeZone", ZONE.toString()));
                    row.put("车辆", v.getOrDefault("vehicleNo", asset.get("车辆")));
                    row.put("车型", v.getOrDefault("vehicleModel", asset.get("车型")));
                    row.put("VIN", vin);
                    row.put("VIN码", vin);
                    row.put("日期", v.getOrDefault("clctDate", fact.date().toString()));
                    row.put("开始时间", v.get("startTime"));
                    row.put("开始SOC(%)", v.get("startSOC"));
                    row.put("结束时间", v.get("endTime"));
                    row.put("结束SOC(%)", v.get("endSOC"));
                    row.put("充电时长", v.get("chargeTime"));
                    row.put("经纬度", v.get("lngLat"));
                    row.put("充电量(kWh)", v.get("chargeCapacity"));
                    row.put("充电类型", v.get("chargeType"));
                    row.put("source", "ORIGINAL_GBOS");
                    rows.add(row);
                }
            }
        }
        if (!query.value("充电类型").isEmpty())
            rows.removeIf(row -> !query.value("充电类型").equals(row.get("充电类型")));
        rows.sort(Comparator.comparing((Map<String, Object> r) -> Objects.toString(r.getOrDefault("结束时间", r.get("开始时间")), "")).reversed());
        return telemetry.page(rows, query);
    }

    /** 充电会话同时保留观测边界与完整性，断点记录在原版起止列中显示未知。 */
    private Map<String, Object> charge(
            TelemetrySample start,
            TelemetrySample end,
            BigDecimal amount,
            Map<String, Object> asset,
            boolean gap) {
        var row = new LinkedHashMap<>(asset);
        row.put("_id", start.vehicleId() + "|" + start.recordedAt() + "|" + end.recordedAt());
        row.put("国家", asset.getOrDefault("国家", ""));
        row.put("所属组织", asset.get("组织名称"));
        row.put("VIN", asset.get("VIN码"));
        row.put("日期", end.recordedAt().atZone(ZONE).toLocalDate());
        row.put("开始时间", gap ? null : start.recordedAt());
        row.put("结束时间", gap ? null : end.recordedAt());
        row.put("开始SOC(%)", gap ? null : start.soc());
        row.put("结束SOC(%)", end.soc());
        row.put("充电时长", gap ? null : duration(Math.max(0L, Duration.between(start.recordedAt(), end.recordedAt()).toSeconds())));
        row.put("充电量(kWh)", amount);
        row.put("经纬度", end.longitude() + "," + end.latitude());
        row.put("时区", ZONE.toString());
        row.put("充电类型", start.signals().get("chargeType"));
        row.put("数据完整性", gap ? "OBSERVATION_GAP" : "CONTINUOUS");
        row.put("观测开始时间", start.recordedAt());
        row.put("观测结束时间", end.recordedAt());
        return row;
    }

    /** 充电时长只累计被连续有效观测覆盖的区间。 */
    private double chargingMinutes(List<TelemetrySample> points) {
        double result = 0;
        for (int index = 1; index < points.size(); index++) {
            var a = points.get(index - 1);
            var b = points.get(index);
            long seconds = Duration.between(a.recordedAt(), b.recordedAt()).toSeconds();
            if (seconds > 0
                    && seconds <= 300
                    && a.chargedKwh() != null
                    && b.chargedKwh() != null
                    && b.chargedKwh().compareTo(a.chargedKwh()) > 0) result += seconds / 60.0;
        }
        return result;
    }

    /** 完整计算集先生成图表再分页，避免翻页改变统计卡或大屏总量。 */
    private BusinessPageVo summary(
            List<Map<String, Object>> rows, BusinessQueryBo query, String report) {
        var page = telemetry.page(rows, query);
        Map<String, Object> summary = new LinkedHashMap<>();
        Map<String, Double> trend = new TreeMap<>(),
                hours = new TreeMap<>(),
                speedWeight = new TreeMap<>(),
                observed = new TreeMap<>();
        Map<String, Long> grades = new TreeMap<>();
        BigDecimal energy = BigDecimal.ZERO, ac = BigDecimal.ZERO, mileage = BigDecimal.ZERO;
        boolean knownEnergy = false, knownAc = false, knownMileage = false;
        double runningHours = 0, weightedSpeed = 0, minutes = 0;
        for (var row : rows) {
            if (row.get("行驶里程(km)") instanceof Number number) {
                knownMileage = true;
                var value = new BigDecimal(number.toString());
                mileage = mileage.add(value);
                trend.merge(String.valueOf(row.get("日期")), value.doubleValue(), Double::sum);
            }
            if (row.get("总能耗(kWh)") instanceof Number number) {
                knownEnergy = true;
                energy = energy.add(new BigDecimal(number.toString()));
            }
            if (row.get("空调能耗(kWh)") instanceof Number number) {
                knownAc = true;
                ac = ac.add(new BigDecimal(number.toString()));
            }
            if (row.get("运行时长(h)") instanceof Number number) {
                runningHours += number.doubleValue();
                hours.merge(String.valueOf(row.get("日期")), number.doubleValue(), Double::sum);
            }
            if (row.get("行驶时长(分钟)") instanceof Number driving
                    && row.get("驻车总时长(分钟)") instanceof Number parked
                    && row.get("平均车速(km/h)") instanceof Number speed) {
                double time = driving.doubleValue() + parked.doubleValue();
                weightedSpeed += time * speed.doubleValue();
                minutes += time;
                String date = String.valueOf(row.get("日期"));
                speedWeight.merge(date, time * speed.doubleValue(), Double::sum);
                observed.merge(date, time, Double::sum);
            }
            if (row.get("评分等级") != null)
                grades.merge(String.valueOf(row.get("评分等级")), 1L, Long::sum);
        }
        summary.put("mileage", knownMileage ? mileage : null);
        summary.put("runningHours", runningHours);
        summary.put("averageSpeed", minutes == 0 ? null : weightedSpeed / minutes);
        if (report.equals("driving")) summary.put("grades", series(grades));
        if (report.equals("energy-analysis") || report.equals("running")) {
            summary.put("trend", series(trend));
            summary.put("hourTrend", series(hours));
            var average = new TreeMap<String, Double>();
            speedWeight.forEach(
                    (date, value) -> {
                        if (observed.get(date) > 0) average.put(date, value / observed.get(date));
                    });
            summary.put("speedTrend", series(average));
        }
        if (report.equals("energy-analysis") && knownEnergy && knownAc) {
            if (ac.compareTo(energy) <= 0)
                summary.put(
                        "composition",
                        List.of(
                                Map.of("label", "空调能耗", "value", ac),
                                Map.of("label", "其余能耗", "value", energy.subtract(ac))));
            else summary.put("warning", "空调能耗大于总能耗，请核对设备累计量，当前不生成占比图");
        }
        return new BusinessPageVo(page.rows(), page.total(), page.page(), page.pageSize(), summary);
    }

    /** 大屏复用已授权的监控、运营与安全读模型，不额外生成静态趋势。 */
    public Map<String, Object> screen(RequestIdentity who, BusinessQueryBo query) {
        var trendFilters = new LinkedHashMap<>(query.filters());
        trendFilters.putIfAbsent("from", LocalDate.now(ZONE).minusDays(29).toString());
        trendFilters.putIfAbsent("to", LocalDate.now(ZONE).toString());
        var operation = query(who, "running", new BusinessQueryBo(1, 200, trendFilters));
        var today = query(who, "today", new BusinessQueryBo(1, 200, Map.of()));
        return Map.of(
                "monitor",
                monitoring.query(who, new BusinessQueryBo(1, 200, Map.of())),
                "operation",
                operation,
                "today",
                today,
                "safety",
                alarmStatistics(who, new BusinessQueryBo(1, 200, trendFilters)),
                "generatedAt",
                Instant.now());
    }

    /** 资产筛选先于聚合执行，不能仅过滤当前页。 */
    private boolean matches(Map<String, Object> asset, Map<String, String> filters) {
        for (String field : List.of("能源类型", "组织名称", "车型", "终端号")) {
            String value = filters.getOrDefault(field, "");
            if (!value.isEmpty() && !String.valueOf(asset.getOrDefault(field, "")).contains(value))
                return false;
        }
        return true;
    }

    /** 重复表头保留分组完整键，两个“总条数”不会相互覆盖。 */
    private void gear(Map<String, Object> row, String group, int d, int l) {
        row.put(group + "::总条数", d + l);
        row.put(group + "::D档/条", d);
        row.put(group + "::L档/条", l);
        row.put(group + "::L档占比(%)", d + l == 0 ? null : 100.0 * l / (d + l));
    }

    /** 时长列沿用原前端HH:mm:ss展示，小时可超过24。 */
    private String duration(long seconds) {
        return String.format(
                Locale.ROOT, "%02d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60);
    }

    /** 图表键和值使用统一可序列化投影，数值精度保留给业务表格。 */
    private List<Map<String, Object>> series(Map<String, ? extends Number> values) {
        return values.entrySet().stream()
                .map(
                        entry ->
                                Map.<String, Object>of(
                                        "label", entry.getKey(), "value", entry.getValue()))
                .toList();
    }

    private List<Map<String, Object>> originalOperationalRows(
            RequestIdentity who,
            OriginalHistoryService original,
            Map<String, Map<String, Object>> vehicles,
            List<String> missingVehicles,
            Set<String> nativePeriods,
            String report,
            BusinessQueryBo query) {
        QueryWindow window = QueryWindow.from(query.filters());
        var rows = new ArrayList<Map<String, Object>>();
        var coveredRunningGroups = new HashSet<String>();
        if (report.equals("running")) {
            LocalDate fromDate = window.from().atZone(ZONE).toLocalDate();
            LocalDate toDate = window.to().minusNanos(1).atZone(ZONE).toLocalDate();
            Map<String, List<OriginalHistoryService.KindDaily>> runningGroups = new LinkedHashMap<>();
            for (var item : original.sourceFacts(who, "source-running", missingVehicles, fromDate, toDate)) {
                String groupKey = item.vehicleId() + "|" + periodForDate(item.date(), query);
                if (nativePeriods.contains(groupKey)) continue;
                runningGroups.computeIfAbsent(groupKey, unused -> new ArrayList<>()).add(item);
            }
            for (var entry : runningGroups.entrySet()) {
                var groupItems = entry.getValue();
                groupItems.sort(Comparator.comparing(OriginalHistoryService.KindDaily::date));
                String vid = groupItems.getFirst().vehicleId();
                var asset = vehicles.get(vid);
                if (asset == null) continue;
                BigDecimal km = BigDecimal.ZERO;
                boolean hasKm = false;
                long runSec = 0L, parkSec = 0L, offSec = 0L;
                String calcMode = Objects.toString(asset.get("里程方案"), "仪表里程");
                String terminalNo = Objects.toString(asset.get("终端号"), "");
                String orgName = Objects.toString(asset.get("组织名称"), "");
                for (var item : groupItems) {
                    var v = item.values();
                    Double dayKm = parseNullableNum(v.getOrDefault("里程(km)", v.get("里程(KM)")));
                    if (dayKm != null) {
                        hasKm = true;
                        km = km.add(BigDecimal.valueOf(Math.max(0.0, dayKm)));
                    }
                    runSec += parseDurationSeconds(Objects.toString(v.get("运行时长"), ""));
                    parkSec += parseDurationSeconds(Objects.toString(v.get("停车时长"), ""));
                    offSec += parseDurationSeconds(Objects.toString(v.get("离线时长"), ""));
                    if (v.get("里程计算方式") != null && !Objects.toString(v.get("里程计算方式")).isBlank()) {
                        calcMode = Objects.toString(v.get("里程计算方式"));
                    }
                    if (v.get("终端号") != null && !Objects.toString(v.get("终端号")).isBlank()) {
                        terminalNo = Objects.toString(v.get("终端号"));
                    }
                    if (v.get("组织名称") != null && !Objects.toString(v.get("组织名称")).isBlank()) {
                        orgName = Objects.toString(v.get("组织名称"));
                    }
                }
                coveredRunningGroups.add(entry.getKey());
                if (!query.value("显示未运行车辆").equals("true") && runSec == 0) continue;
                var row = new LinkedHashMap<>(asset);
                row.put("_id", entry.getKey());
                row.put("日期", periodForDate(groupItems.getFirst().date(), query));
                row.put("终端号", terminalNo);
                row.put("组织名称", orgName);
                row.put("所属组织", orgName);
                row.put("行驶里程(km)", hasKm ? km.setScale(2, RoundingMode.HALF_UP) : null);
                row.put("里程(km)", row.get("行驶里程(km)"));
                row.put("总里程(km)", row.get("行驶里程(km)"));
                row.put("当日已行驶里程(km)", row.get("行驶里程(km)"));
                row.put("里程计算方式", calcMode);
                row.put("行驶时长(分钟)", round2(runSec / 60.0));
                row.put("运行时长", duration(runSec));
                row.put("运行时长(h)", round2(runSec / 3600.0));
                row.put("驻车总时长(分钟)", round2(parkSec / 60.0));
                row.put("停车时长", duration(parkSec));
                row.put("离线时长", duration(offSec));
                row.put("source", "ORIGINAL_GBOS");
                rows.add(row);
            }
        }
        List<String> kinds = report.equals("driving") ? List.of("energy", "alarm-stat") : List.of("energy");
        var facts = original.dailyFactsBatch(who, kinds, missingVehicles, window);
        if (facts.isEmpty()) return rows;
        LocalDate todayDate = LocalDate.now(ZONE);

        Map<String, List<OriginalHistoryService.KindDaily>> energyByGroup = new LinkedHashMap<>();
        Map<String, List<OriginalHistoryService.KindDaily>> alarmByGroup = new HashMap<>();
        for (var fact : facts) {
            if (report.equals("today") && !fact.date().equals(todayDate)) continue;
            String groupKey = fact.vehicleId() + "|" + periodForDate(fact.date(), query);
            if (report.equals("running") && nativePeriods.contains(groupKey)) continue;
            if ("energy".equals(fact.kind())) {
                if (!coveredRunningGroups.contains(groupKey)) {
                    energyByGroup.computeIfAbsent(groupKey, unused -> new ArrayList<>()).add(fact);
                }
            } else if ("alarm-stat".equals(fact.kind())) {
                alarmByGroup.computeIfAbsent(groupKey, unused -> new ArrayList<>()).add(fact);
            }
        }

        for (var entry : energyByGroup.entrySet()) {
            var groupFacts = new ArrayList<>(entry.getValue());
            groupFacts.sort(Comparator.comparing(OriginalHistoryService.KindDaily::date));
            String vid = groupFacts.getFirst().vehicleId();
            var asset = vehicles.get(vid);
            if (asset == null) continue;
            boolean gpsPlan = "GPS里程".equals(asset.get("里程方案"));
            double runMin = 0, parkMin = 0, airRun = 0, airPark = 0;
            double idle5Min = 0, idle10Min = 0, chargeMin = 0, weightedSpeed = 0;
            int idle5Cnt = 0, idle10Cnt = 0, dTotal = 0, lTotal = 0, dStart = 0, lStart = 0;
            int spd50 = 0, spd55 = 0, brakeCnt = 0, pedalCnt = 0;
            BigDecimal mileage = BigDecimal.ZERO, consumed = BigDecimal.ZERO, charged = BigDecimal.ZERO;
            boolean hasMileage = false, hasEnergy = false, hasCharge = false;
            Double firstSoc = null, lastSoc = null;
            String evaluation = null;

            for (var item : groupFacts) {
                var v = item.values();
                if (!gpsPlan && v.get("mileage") != null) {
                    hasMileage = true;
                    mileage = mileage.add(BigDecimal.valueOf(Math.max(0.0, parseNum(v.get("mileage")))));
                }
                double r = Math.max(0.0, parseNum(v.get("runTime")));
                double p = Math.max(0.0, parseNum(v.get("parkTime")));
                runMin += r;
                parkMin += p;
                airRun += Math.max(0.0, parseNum(v.get("airRunTime")));
                airPark += Math.max(0.0, parseNum(v.get("airParkTime")));
                double spd = Math.max(0.0, parseNum(v.get("avgSpeed")));
                if (r > 0 && spd > 0) weightedSpeed += r * spd;
                if (v.get("consumptionUit") != null) {
                    hasEnergy = true;
                    consumed = consumed.add(BigDecimal.valueOf(Math.max(0.0, parseNum(v.get("consumptionUit")))));
                }
                if (v.get("chargeCapacity") != null) {
                    hasCharge = true;
                    charged = charged.add(BigDecimal.valueOf(Math.max(0.0, parseNum(v.get("chargeCapacity")))));
                }
                chargeMin += Math.max(0.0, parseNum(v.get("chargeTime")));
                idle5Cnt += (int) Math.max(0, Math.round(parseNum(v.get("idleSpeed5Count"))));
                idle5Min += Math.max(0.0, parseNum(v.get("idleSpeed5Time")));
                idle10Cnt += (int) Math.max(0, Math.round(parseNum(v.get("idleSpeed10Count"))));
                idle10Min += Math.max(0.0, parseNum(v.get("idleSpeed10Time")));
                dTotal += (int) Math.max(0, Math.round(parseNum(v.get("dTotalCount"))));
                lTotal += (int) Math.max(0, Math.round(parseNum(v.get("lTotalCount"))));
                dStart += (int) Math.max(0, Math.round(parseNum(v.get("dStartCount"))));
                lStart += (int) Math.max(0, Math.round(parseNum(v.get("lStartCount"))));
                spd50 += (int) Math.max(0, Math.round(parseNum(v.get("speed50Count"))));
                spd55 += (int) Math.max(0, Math.round(parseNum(v.get("speed55Count"))));
                brakeCnt += (int) Math.max(0, Math.round(parseNum(v.get("brakeTotalCount"))));
                pedalCnt += (int) Math.max(0, Math.round(parseNum(v.get("pedal50Count"))));
                if (firstSoc == null && v.get("firstSoc") != null) firstSoc = parseNum(v.get("firstSoc"));
                if (v.get("lastSoc") != null) lastSoc = parseNum(v.get("lastSoc"));
                if (groupFacts.size() == 1 && v.get("evaluation") != null) {
                    evaluation = Objects.toString(v.get("evaluation"), null);
                }
            }

            if (report.equals("running")
                    && !query.value("显示未运行车辆").equals("true")
                    && runMin == 0) {
                continue;
            }
            var row = new LinkedHashMap<>(asset);
            row.put("_id", entry.getKey());
            row.put("日期", periodForDate(groupFacts.getFirst().date(), query));
            row.put("行驶里程(km)", hasMileage ? mileage.setScale(2, RoundingMode.HALF_UP) : null);
            row.put("里程(km)", row.get("行驶里程(km)"));
            row.put("总里程(km)", row.get("行驶里程(km)"));
            row.put("当日已行驶里程(km)", row.get("行驶里程(km)"));
            row.put("里程计算方式", asset.get("里程方案") == null ? "仪表里程" : asset.get("里程方案"));
            row.put("行驶时长(分钟)", round2(runMin));
            row.put("运行时长", duration(Math.round(runMin * 60)));
            row.put("运行时长(h)", round2(runMin / 60.0));
            row.put("驻车总时长(分钟)", round2(parkMin));
            row.put("停车时长", duration(Math.round(parkMin * 60)));
            long windowSec = Duration.between(window.from(), window.to()).toSeconds();
            long missingSec = Math.round(windowSec - (runMin + parkMin) * 60);
            row.put("离线时长", duration(Math.max(0, missingSec)));
            row.put("行车空调时长(分钟)", round2(airRun));
            row.put("驻车空调时长(分钟)", round2(airPark));
            row.put("空调开启时长(分钟)", round2(airRun + airPark));
            row.put("总能耗(kWh)", hasEnergy ? consumed.setScale(2, RoundingMode.HALF_UP) : null);
            row.put(
                    "百公里能耗(kWh/100km)",
                    hasMileage && hasEnergy && mileage.signum() > 0
                            ? consumed.multiply(BigDecimal.valueOf(100)).divide(mileage, 2, RoundingMode.HALF_UP)
                            : null);
            row.put("充电量(kWh)", hasCharge ? charged.setScale(2, RoundingMode.HALF_UP) : null);
            row.put("充电时长(分钟)", round2(chargeMin));
            row.put("空调能耗(kWh)", null);
            row.put("占总能耗比例(%)", null);
            row.put("出车前SOC(%)", firstSoc);
            row.put("收车后SOC(%)", lastSoc);
            Double avgSpd = runMin > 0 && weightedSpeed > 0 ? round2(weightedSpeed / runMin) : null;
            row.put("平均车速(km/h)", avgSpd);
            row.put("平均速度(km/h)", avgSpd);
            row.put("最后车速(km/h)", null);
            row.put("最高车速(km/h)", null);
            gear(row, "档位整体情况", dTotal, lTotal);
            gear(row, "起步阶段档位统计", dStart, lStart);
            row.put("50 < 车速 < 55(km/h)", spd50);
            row.put("车速 ≥ 55(km/h)", spd55);
            row.put("总运行和起步阶段L档占比大于50%(×)", lTotal > dTotal && lStart > dStart ? "×" : "");
            row.put("全天停车怠速统计:5≤怠速时长<10(分钟):怠速次数", idle5Cnt);
            row.put("全天停车怠速统计:5≤怠速时长<10(分钟):怠速时长(分钟)", round2(idle5Min));
            row.put("全天停车怠速统计:怠速时长≥10(分钟):怠速次数", idle10Cnt);
            row.put("全天停车怠速统计:怠速时长≥10(分钟):怠速时长(分钟)", round2(idle10Min));
            row.put("制动总次数", brakeCnt);
            row.put("加速踏板深度50以上次数", pedalCnt);
            row.put("最后GPS时间", null);
            row.put("最后上线时间", groupFacts.getLast().date().toString());
            row.put("最后地理位置", null);
            row.put("source", "ORIGINAL_GBOS");
            applyOperationalOriginalAliases(row, evaluation);
            if (report.equals("driving")) {
                var events = expandOriginalAlarmEvents(alarmByGroup.getOrDefault(entry.getKey(), List.of()));
                score(row, events);
            }
            rows.add(row);
        }
        return rows;
    }

    /** 补充与原 G-BOS 车辆能耗 1:1 对齐的展示键，同时保留既有的内部与 AI 兼容键。 */
    private void applyOperationalOriginalAliases(Map<String, Object> row, String customEvaluation) {
        row.put("所属组织", row.get("组织名称"));
        row.put("开始SOC(%)", row.get("出车前SOC(%)"));
        row.put("结束SOC(%)", row.get("收车后SOC(%)"));
        row.put("停车时长(分钟)", row.get("驻车总时长(分钟)"));
        row.put("停车空调时长(分钟)", row.get("驻车空调时长(分钟)"));
        row.put("运行阶段D/L挡总条数", row.get("档位整体情况::总条数"));
        row.put("运行阶段D挡条数", row.get("档位整体情况::D档/条"));
        row.put("运行阶段L挡条数", row.get("档位整体情况::L档/条"));
        row.put("运行阶段L挡比例(%)", row.get("档位整体情况::L档占比(%)"));
        row.put("起步阶段D/L挡总条数", row.get("起步阶段档位统计::总条数"));
        row.put("起步阶段D挡条数", row.get("起步阶段档位统计::D档/条"));
        row.put("起步阶段L挡条数", row.get("起步阶段档位统计::L档/条"));
        row.put("起步阶段L挡比例(%)", row.get("起步阶段档位统计::L档占比(%)"));
        row.put("50至55km/h条数", row.get("50 < 车速 < 55(km/h)"));
        row.put("55km/h以上条数", row.get("车速 ≥ 55(km/h)"));
        row.put("评估", customEvaluation != null ? customEvaluation : row.get("总运行和起步阶段L档占比大于50%(×)"));
        row.put("5分钟怠速次数", row.get("全天停车怠速统计:5≤怠速时长<10(分钟):怠速次数"));
        row.put("5分钟怠速时长(分钟)", row.get("全天停车怠速统计:5≤怠速时长<10(分钟):怠速时长(分钟)"));
        row.put("10分钟怠速次数", row.get("全天停车怠速统计:怠速时长≥10(分钟):怠速次数"));
        row.put("10分钟怠速时长(分钟)", row.get("全天停车怠速统计:怠速时长≥10(分钟):怠速时长(分钟)"));
        row.put("制动次数", row.get("制动总次数"));
        row.put("油门踏板深度超过50%次数", row.get("加速踏板深度50以上次数"));
    }

    private long parseDurationSeconds(String text) {
        if (text == null || text.isBlank()) return 0L;
        String trimmed = text.trim();
        if (trimmed.matches("^\\d+$")) return Long.parseLong(trimmed);
        String[] parts = trimmed.split(":");
        if (parts.length == 3) {
            try {
                return Long.parseLong(parts[0]) * 3600 + Long.parseLong(parts[1]) * 60 + Long.parseLong(parts[2]);
            } catch (NumberFormatException ignored) {
                return 0L;
            }
        }
        return 0L;
    }

    private String periodForDate(LocalDate date, BusinessQueryBo query) {
        if (query.value("统计方式").equals("汇总")) return "汇总";
        if (query.value("统计方式").equals("月")) return YearMonth.from(date).toString();
        return date.toString();
    }

    private List<Map<String, Object>> expandOriginalAlarmEvents(List<OriginalHistoryService.KindDaily> alarmStats) {
        var events = new ArrayList<Map<String, Object>>();
        for (var stat : alarmStats) {
            extractAlarmStatTypes(stat.values()).forEach((name, cnt) -> {
                for (long i = 0; i < Math.min(cnt, 1000L); i++) {
                    events.add(Map.of("报警类型", name));
                }
            });
        }
        return events;
    }

    private static final class OriginalProfileOverlay {
        final Map<LocalDate, BigDecimal> dailyMileage = new TreeMap<>();
        final Map<String, Double> vehicleMileages = new HashMap<>();
        final Map<LocalDate, Set<String>> observedVehicles = new TreeMap<>();
        final Map<LocalDate, Set<String>> receivedVehicles = new TreeMap<>();
        final List<Map<String, Object>> dailySpeedRows = new ArrayList<>();
        final Map<Integer, Long> hourlyPoints = new HashMap<>();
        final Map<Integer, Double> hourlyAvgSpeed = new HashMap<>();
        final Map<Integer, Double> hourlyMaxSpeed = new HashMap<>();
        final Map<Integer, Long> hourlyAlarms = new HashMap<>();
        final Map<Integer, Long> hourlyFaults = new HashMap<>();
        final List<Map<String, Object>> vehicleTelemetryRows = new ArrayList<>();
        final List<Map<String, Object>> vehicleAlarmRows = new ArrayList<>();
        final List<Map<String, Object>> faultCodes = new ArrayList<>();
        final List<Map<String, Object>> alarmTypes = new ArrayList<>();
        final List<Map<String, Object>> recentEvents = new ArrayList<>();
        final Map<LocalDate, long[]> dailyAlarms = new TreeMap<>();
        final List<ReportDeepDiveHelper.FaultItem> faultItems = new ArrayList<>();
        final Map<String, Map<LocalDate, ReportDeepDiveHelper.DailyVehicleOps>> dailyOps = new HashMap<>();
        final Set<String> chargeSessionDayKeys = new HashSet<>();
        final Map<String, Double> energyFallbackChargeKwh = new HashMap<>();
        long operationSamples;
        long movingPoints;
        long idlePoints;
        long parkedPoints;
        long acPoints;
        long overspeedPoints;
        long bucketZero;
        long bucketLow;
        long bucketMid;
        long bucketHigh;
        long bucketOverspeed;
        double avgSpeed;
        double movingAvgSpeed;
        double maxSpeed;
        Double avgSoc;
        long totalAlarms;
        long totalFaults;
        long level3;
        long level2;
        long level1;
        long level0;
    }

    private OriginalProfileOverlay buildOriginalProfileOverlay(
            RequestIdentity who,
            OriginalHistoryService original,
            Map<String, Map<String, Object>> vehicles,
            List<String> origTeleIds,
            List<String> origAlarmIds,
            List<OriginalHistoryService.KindDaily> batch,
            QueryWindow window) {
        var overlay = new OriginalProfileOverlay();
        Set<String> teleSet = Set.copyOf(origTeleIds);
        Set<String> alarmSet = Set.copyOf(origAlarmIds);

        var opCounts = origTeleIds.isEmpty()
                ? new OriginalHistoryService.OperationCounts(0L, Map.of(), Map.of(), Map.of(), Map.of())
                : original.operationCounts(who, "vehicleControlUnit", origTeleIds, window);
        var vcuSamples = origTeleIds.isEmpty()
                ? List.<Map<String, Object>>of()
                : original.signalSamples(who, "vehicleControlUnit", origTeleIds, window);

        overlay.operationSamples = opCounts.totalSamples();
        opCounts.byBjHour().forEach(overlay.hourlyPoints::put);
        opCounts.vehiclesByDate().forEach((date, vids) ->
                overlay.receivedVehicles.computeIfAbsent(date, unused -> new HashSet<>()).addAll(vids));

        // 1. Speed/SOC aggregation from bounded VCU CAN frames (with isolated single-second spike guard)
        long vcuSpeedTotal = 0, vcuMoving = 0, vcuOverspeed = 0;
        double vcuSpeedSum = 0, vcuMovingSpeedSum = 0, vcuSocSum = 0;
        long vcuSocCount = 0;
        Map<LocalDate, double[]> dailyVcuSpeed = new TreeMap<>(); // [sum, cnt, max]
        Map<Integer, double[]> hourlyVcuSpeed = new HashMap<>();  // [sum, cnt, max]
        Map<String, double[]> vehicleVcu = new HashMap<>(); // [sumMovSpd, movCnt, maxSpd, socSum, socCnt, overspd, spdCnt]

        Map<String, List<Map<String, Object>>> speedSeriesByVeh = new HashMap<>();
        for (var row : vcuSamples) {
            String vid = String.valueOf(row.getOrDefault("vehicleId", ""));
            if (!teleSet.contains(vid)) continue;
            Instant ts = row.get("数据时间") instanceof Instant i ? i : null;
            Double spd = parseNullableNum(row.get("车速(km/h)"));
            if (spd == null) spd = parseNullableNum(row.get("S0101010048"));
            if (spd != null && Double.isFinite(spd) && spd >= 0 && spd <= 250) {
                var pt = new LinkedHashMap<String, Object>();
                pt.put("time", ts != null ? ts.toString() : "");
                pt.put("value", spd);
                speedSeriesByVeh.computeIfAbsent(vid, unused -> new ArrayList<>()).add(pt);
            }
            Double soc = parseNullableNum(row.get("电池荷电状态(%)"));
            if (soc == null) soc = parseNullableNum(row.get("S0101010028"));
            if (soc != null && Double.isFinite(soc) && soc >= 0 && soc <= 100) {
                vcuSocSum += soc;
                vcuSocCount++;
                double[] vv = vehicleVcu.computeIfAbsent(vid, unused -> new double[7]);
                vv[3] += soc;
                vv[4]++;
            }
        }
        for (var entry : speedSeriesByVeh.entrySet()) {
            String vid = entry.getKey();
            var pts = entry.getValue();
            pts.sort(Comparator.comparing(pt -> String.valueOf(pt.get("time"))));
            ReportDeepDiveHelper.filterIsolatedSpikes(pts, "车速(km/h)");
            for (var pt : pts) {
                double spd = asDouble(pt.get("value"));
                vcuSpeedTotal++;
                vcuSpeedSum += spd;
                if (spd > overlay.maxSpeed) overlay.maxSpeed = round2(spd);
                if (spd == 0) {
                    overlay.bucketZero++;
                } else {
                    vcuMoving++;
                    vcuMovingSpeedSum += spd;
                    if (spd <= 30) overlay.bucketLow++;
                    else if (spd <= 60) overlay.bucketMid++;
                    else if (spd <= 80) overlay.bucketHigh++;
                    else {
                        overlay.bucketOverspeed++;
                        vcuOverspeed++;
                    }
                }
                double[] vv = vehicleVcu.computeIfAbsent(vid, unused -> new double[7]);
                vv[6]++;
                if (spd > 0) {
                    vv[0] += spd;
                    vv[1]++;
                }
                if (spd > vv[2]) vv[2] = spd;
                if (spd > 80) vv[5]++;

                String rawTime = String.valueOf(pt.get("time"));
                if (!rawTime.isBlank()) {
                    Instant ts = Instant.parse(rawTime);
                    var zdt = ts.atZone(ZONE);
                    LocalDate d = zdt.toLocalDate();
                    double[] ds = dailyVcuSpeed.computeIfAbsent(d, unused -> new double[3]);
                    ds[0] += spd;
                    ds[1]++;
                    if (spd > ds[2]) ds[2] = spd;

                    int bjHour = zdt.getHour();
                    double[] hs = hourlyVcuSpeed.computeIfAbsent(bjHour, unused -> new double[3]);
                    hs[0] += spd;
                    hs[1]++;
                    if (spd > hs[2]) hs[2] = spd;
                }
            }
        }

        // Supplement peak speed per day/vehicle/hour from source-alarm-events overspeed records (zero COS cost)
        Map<LocalDate, Double> alarmDailyMaxSpeed = new TreeMap<>();
        Map<String, Double> alarmVehicleMaxSpeed = new HashMap<>();
        LocalDate fromLocal = window.from().atZone(ZONE).toLocalDate();
        LocalDate throughLocal = window.to().minusNanos(1).atZone(ZONE).toLocalDate();
        List<String> speedAlarmIds = !origTeleIds.isEmpty() ? origTeleIds : origAlarmIds;
        if (!speedAlarmIds.isEmpty() && !throughLocal.isBefore(fromLocal)) {
            for (var alarmRow : original.sourceFacts(who, "source-alarm-events", speedAlarmIds, fromLocal, throughLocal)) {
                var vals = alarmRow.values();
                String alarmType = String.valueOf(vals.getOrDefault("报警类型", ""));
                if (!alarmType.contains("超速")) continue;
                Double spd = parseNullableNum(vals.get("车速(km/h)"));
                if (spd == null || !Double.isFinite(spd) || spd <= 0 || spd > 250) continue;
                if (spd > overlay.maxSpeed) overlay.maxSpeed = round2(spd);
                String rawStart = vals.get("报警开始时间") instanceof String s ? s : "";
                Instant startTs = parseBeijingTime(rawStart);
                LocalDate d = startTs != null ? startTs.atZone(ZONE).toLocalDate() : alarmRow.date();
                alarmDailyMaxSpeed.merge(d, spd, Math::max);
                alarmVehicleMaxSpeed.merge(alarmRow.vehicleId(), spd, Math::max);
                if (startTs != null) {
                    int h = startTs.atZone(ZONE).getHour();
                    double[] hs = hourlyVcuSpeed.computeIfAbsent(h, unused -> new double[3]);
                    if (spd > hs[2]) hs[2] = spd;
                }
            }
        }

        // 2. Process energy + fault + alarm-stat daily reports
        double runMin = 0, parkMin = 0, idleMin = 0, acMin = 0, energyAvgSpdWeighted = 0, energySocSum = 0;
        long energySocCnt = 0;
        Map<LocalDate, double[]> dailyEnergySpd = new TreeMap<>(); // [weighted, weight]
        Map<String, Double> faultCodeHoursOrOccur = new HashMap<>(); // reuse below
        record FaultAgg(String code, String eventType, String desc, int maxLevel,
                        long occurrences, Set<String> vehicles, long durationSec) {}
        Map<String, long[]> faultAggNums = new HashMap<>(); // [occ, durSec, maxLevel]
        Map<String, String[]> faultAggMeta = new HashMap<>(); // [eventType, desc]
        Map<String, Set<String>> faultAggVehicles = new HashMap<>();
        Map<String, Long> alarmTypeCounts = new HashMap<>();
        Map<String, long[]> vehicleAlarmStats = new HashMap<>(); // [alarms, faults, l3, l2, l1]
        List<Map.Entry<Instant, Map<String, Object>>> recentFaults = new ArrayList<>();

        for (var fact : batch) {
            String vid = fact.vehicleId();
            var v = fact.values();
            if ("energy".equals(fact.kind()) && teleSet.contains(vid)) {
                overlay.receivedVehicles.computeIfAbsent(fact.date(), unused -> new HashSet<>()).add(vid);
                var asset = vehicles.get(vid);
                boolean gpsPlan = asset != null && "GPS里程".equals(asset.get("里程方案"));
                if (!gpsPlan && v.get("mileage") != null) {
                    double km = Math.max(0.0, parseNum(v.get("mileage")));
                    overlay.dailyMileage.merge(fact.date(), BigDecimal.valueOf(km), BigDecimal::add);
                    overlay.vehicleMileages.merge(vid, km, Double::sum);
                    overlay.observedVehicles.computeIfAbsent(fact.date(), unused -> new HashSet<>()).add(vid);
                }
                double r = Math.max(0.0, parseNum(v.get("runTime")));
                double p = Math.max(0.0, parseNum(v.get("parkTime")));
                double idle = Math.max(0.0, parseNum(v.get("idleSpeed5Time")))
                        + Math.max(0.0, parseNum(v.get("idleSpeed10Time")));
                double ac = Math.max(0.0, parseNum(v.get("airRunTime")))
                        + Math.max(0.0, parseNum(v.get("airParkTime")));
                double dayAvgSpd = Math.max(0.0, parseNum(v.get("avgSpeed")));
                double dayKm = v.get("mileage") == null ? 0.0 : Math.max(0.0, parseNum(v.get("mileage")));
                double dayConsumption = Math.max(0.0, parseNum(v.get("consumptionUit")));
                double dayFallbackCharge = Math.max(0.0, parseNum(v.get("chargeCapacity")));
                var ops = overlay.dailyOps
                        .computeIfAbsent(vid, unused -> new HashMap<>())
                        .computeIfAbsent(fact.date(), unused -> new ReportDeepDiveHelper.DailyVehicleOps());
                if (!gpsPlan && dayKm > 0) ops.mileageKm += dayKm;
                ops.energyKwh += dayConsumption;
                ops.energyObserved |= parseNullableNum(v.get("consumptionUit")) != null;
                ops.drivingMinutes += r;
                ops.idleStandingMinutes += p;
                ops.acMinutes += ac;
                ops.online = true;
                if (dayFallbackCharge > 0) {
                    overlay.energyFallbackChargeKwh.merge(vid + "|" + fact.date(), dayFallbackCharge, Double::sum);
                }
                runMin += r;
                parkMin += p;
                idleMin += idle;
                acMin += ac;
                if (r > 0 && dayAvgSpd > 0) {
                    energyAvgSpdWeighted += r * dayAvgSpd;
                    double[] des = dailyEnergySpd.computeIfAbsent(fact.date(), unused -> new double[2]);
                    des[0] += r * dayAvgSpd;
                    des[1] += r;
                }
                Double fSoc = parseNullableNum(v.get("firstSoc"));
                Double lSoc = parseNullableNum(v.get("lastSoc"));
                if (fSoc != null) {
                    energySocSum += fSoc;
                    energySocCnt++;
                }
                if (lSoc != null) {
                    energySocSum += lSoc;
                    energySocCnt++;
                }
            } else if ("charge".equals(fact.kind()) && teleSet.contains(vid)) {
                String rawStart = v.get("startTime") instanceof String s ? s : "";
                Instant startTs = parseBeijingTime(rawStart);
                LocalDate chargeDate = startTs != null ? startTs.atZone(ZONE).toLocalDate() : fact.date();
                double chargeKwh = Math.max(0.0, parseNum(v.get("chargeCapacity")));
                var ops = overlay.dailyOps
                        .computeIfAbsent(vid, unused -> new HashMap<>())
                        .computeIfAbsent(chargeDate, unused -> new ReportDeepDiveHelper.DailyVehicleOps());
                ops.chargeKwh += chargeKwh;
                ops.chargeCount += 1;
                ops.online = true;
                overlay.chargeSessionDayKeys.add(vid + "|" + chargeDate);
            } else if ("fault".equals(fact.kind()) && alarmSet.contains(vid)) {
                int lvl = parseFaultLevel(v.get("faultLevel"));
                overlay.totalAlarms++;
                overlay.totalFaults++;
                if (lvl == 3) overlay.level3++;
                else if (lvl == 2) overlay.level2++;
                else if (lvl == 1) overlay.level1++;
                else overlay.level0++;

                long[] va = vehicleAlarmStats.computeIfAbsent(vid, unused -> new long[5]);
                va[0]++;
                va[1]++;
                if (lvl == 3) va[2]++;
                else if (lvl == 2) va[3]++;
                else if (lvl == 1) va[4]++;

                String rawFrom = v.get("fromTime") instanceof String s ? s : "";
                Instant fromTs = parseBeijingTime(rawFrom);
                LocalDate faultDate = fromTs != null ? fromTs.atZone(ZONE).toLocalDate() : fact.date();
                overlay.dailyAlarms.merge(faultDate, new long[] {1L, 1L}, (a, b) -> new long[] {a[0] + b[0], a[1] + b[1]});
                if (fromTs != null) {
                    int h = fromTs.atZone(ZONE).getHour();
                    overlay.hourlyAlarms.merge(h, 1L, Long::sum);
                    overlay.hourlyFaults.merge(h, 1L, Long::sum);
                }

                String code = String.valueOf(v.getOrDefault("faultCode", "")).trim();
                String fName = FaultCodeCatalog.resolveDescription(code, String.valueOf(v.getOrDefault("faultName", "")).trim());
                var dictEntry = FaultCodeCatalog.lookup(code);
                if (lvl == 0 && dictEntry != null) lvl = FaultCodeCatalog.levelNumber(dictEntry, lvl);
                String fType = String.valueOf(v.getOrDefault("faultType", "整车故障")).trim();
                long dur = Math.max(0L, Math.round(parseNum(v.get("duration"))));
                if (!code.isEmpty()) {
                    String key = FaultCodeCatalog.canonicalKey(code);
                    long[] agg = faultAggNums.computeIfAbsent(key, unused -> new long[3]);
                    agg[0]++;
                    agg[1] += dur;
                    agg[2] = Math.max(agg[2], lvl);
                    String decCode = FaultCodeCatalog.decimalCode(code);
                    String displayCode = !decCode.isEmpty() && !decCode.equals(code)
                            ? code + " (" + decCode + ")"
                            : code;
                    faultAggMeta.putIfAbsent(key, new String[] {
                            fName.isEmpty() ? fType : fName,
                            fName.isEmpty() ? fType : fType + " · " + fName,
                            displayCode
                    });
                    faultAggVehicles.computeIfAbsent(key, unused -> new HashSet<>()).add(vid);
                }

                var asset = vehicles.getOrDefault(vid, Map.of());
                String plateNo = String.valueOf(v.getOrDefault("vehicleNo", asset.getOrDefault("车牌号", vid)));
                String energyType = String.valueOf(v.getOrDefault("energyType", asset.getOrDefault("能源类型", "—")));
                String orgName = String.valueOf(v.getOrDefault("deptName", asset.getOrDefault("组织名称", "—")));
                Instant startedTs = fromTs != null ? fromTs : fact.date().atStartOfDay(ZONE).toInstant();
                String canonicalCode = FaultCodeCatalog.canonicalKey(code);
                String decCode = FaultCodeCatalog.decimalCode(code);
                String displayCode = !decCode.isEmpty() && !decCode.equals(code) ? code + " (" + decCode + ")" : code;
                boolean catalogued = FaultCodeCatalog.isCatalogued(code);
                String mech = FaultCodeCatalog.mechanism(code);
                String resolvedTitle = fName.isEmpty() ? fType : fName;
                String originalEventId = "orig-fault|" + vid + "|" + fact.date() + "|" + fact.ordinal();
                overlay.faultItems.add(new ReportDeepDiveHelper.FaultItem(
                        originalEventId,
                        vid,
                        plateNo,
                        orgName,
                        energyType,
                        lvl,
                        code,
                        displayCode,
                        canonicalCode,
                        resolvedTitle,
                        mech,
                        catalogued,
                        startedTs,
                        dur,
                        "历史归档"));

                var event = new LinkedHashMap<String, Object>();
                event.put("_id", originalEventId);
                event.put("vehicleId", vid);
                event.put("车牌号", plateNo);
                event.put("报警类型", fName.isEmpty() ? fType : fName);
                event.put("故障码", code);
                event.put("原始故障码", code);
                String decEventCode = FaultCodeCatalog.decimalCode(code);
                if (!decEventCode.isEmpty()) event.put("十进制故障码", decEventCode);
                event.put("故障描述", fName);
                event.put("报警等级", lvl);
                event.put("报警开始时间", fromTs != null ? fromTs.toString() : fact.date().toString());
                event.put("持续时长(秒)", dur);
                event.put("处理状态", "历史归档");
                event.put("source", "ORIGINAL_GBOS");
                recentFaults.add(Map.entry(fromTs != null ? fromTs : fact.date().atStartOfDay(ZONE).toInstant(), event));
            } else if ("alarm-stat".equals(fact.kind()) && alarmSet.contains(vid)) {
                var types = extractAlarmStatTypes(v);
                long rowTotal = Math.max(0L, Math.round(parseNum(v.get("totalCount"))));
                long sumTypes = types.values().stream().mapToLong(Long::longValue).sum();
                long alarmsInRow = Math.max(rowTotal, sumTypes);
                if (alarmsInRow > 0) {
                    overlay.totalAlarms += alarmsInRow;
                    overlay.level1 += alarmsInRow;
                    long[] va = vehicleAlarmStats.computeIfAbsent(vid, unused -> new long[5]);
                    va[0] += alarmsInRow;
                    va[4] += alarmsInRow;
                    overlay.dailyAlarms.merge(fact.date(), new long[] {alarmsInRow, 0L},
                            (a, b) -> new long[] {a[0] + b[0], a[1] + b[1]});
                    types.forEach((name, cnt) -> alarmTypeCounts.merge(name, cnt, Long::sum));
                }
            }
        }

        // 若某车某日未同步单独的“充电记录”会话，则回退采用能耗日报中的 chargeCapacity
        overlay.energyFallbackChargeKwh.forEach((key, fallbackKwh) -> {
            if (!overlay.chargeSessionDayKeys.contains(key)) {
                int sep = key.indexOf('|');
                String vid = key.substring(0, sep);
                LocalDate day = LocalDate.parse(key.substring(sep + 1));
                var ops = overlay.dailyOps
                        .computeIfAbsent(vid, unused -> new HashMap<>())
                        .computeIfAbsent(day, unused -> new ReportDeepDiveHelper.DailyVehicleOps());
                ops.chargeKwh += fallbackKwh;
                ops.chargeCount += 1;
            }
        });

        // 3. Convert metrics into VehicleProfile summary structures
        long effectiveOpSamples = overlay.operationSamples;
        double totalRuntimeMin = runMin + parkMin;
        if (effectiveOpSamples > 0) {
            if (totalRuntimeMin > 0) {
                overlay.movingPoints = Math.round(effectiveOpSamples * (runMin / totalRuntimeMin));
                overlay.idlePoints = Math.min(effectiveOpSamples - overlay.movingPoints,
                        Math.round(effectiveOpSamples * (idleMin / totalRuntimeMin)));
                overlay.parkedPoints = Math.max(0L, effectiveOpSamples - overlay.movingPoints - overlay.idlePoints);
                overlay.acPoints = Math.round(effectiveOpSamples * Math.min(1.0, acMin / totalRuntimeMin));
            } else if (vcuSpeedTotal > 0) {
                overlay.movingPoints = Math.round(effectiveOpSamples * ((double) vcuMoving / vcuSpeedTotal));
                overlay.parkedPoints = Math.max(0L, effectiveOpSamples - overlay.movingPoints);
            }
            if (vcuSpeedTotal > 0) {
                overlay.overspeedPoints = Math.round(effectiveOpSamples * ((double) vcuOverspeed / vcuSpeedTotal));
            }
        }
        overlay.avgSpeed = vcuSpeedTotal > 0
                ? round2(vcuSpeedSum / vcuSpeedTotal)
                : (totalRuntimeMin > 0 ? round2(energyAvgSpdWeighted / totalRuntimeMin) : 0.0);
        overlay.movingAvgSpeed = vcuMoving > 0
                ? round2(vcuMovingSpeedSum / vcuMoving)
                : (runMin > 0 ? round2(energyAvgSpdWeighted / runMin) : 0.0);
        overlay.avgSoc = vcuSocCount > 0
                ? round2(vcuSocSum / vcuSocCount)
                : (energySocCnt > 0 ? round2(energySocSum / energySocCnt) : null);

        var allDates = new TreeSet<LocalDate>(opCounts.byDate().keySet());
        allDates.addAll(dailyEnergySpd.keySet());
        allDates.addAll(dailyVcuSpeed.keySet());
        allDates.addAll(alarmDailyMaxSpeed.keySet());
        for (LocalDate d : allDates) {
            double[] vs = dailyVcuSpeed.get(d);
            double[] es = dailyEnergySpd.get(d);
            double dAvg = es != null && es[1] > 0 ? round2(es[0] / es[1])
                    : (vs != null && vs[1] > 0 ? round2(vs[0] / vs[1]) : 0.0);
            double vcuMax = vs != null ? vs[2] : 0.0;
            double alarmMax = alarmDailyMaxSpeed.getOrDefault(d, 0.0);
            double dMax = round2(Math.max(Math.max(vcuMax, alarmMax), dAvg));
            long pts = opCounts.byDate().getOrDefault(d, vs != null ? Math.round(vs[1]) : 0L);
            var row = new LinkedHashMap<String, Object>();
            row.put("business_date", d.toString());
            row.put("points", pts);
            row.put("avg_speed", dAvg);
            row.put("max_speed", dMax);
            overlay.dailySpeedRows.add(row);
        }
        hourlyVcuSpeed.forEach((h, hs) -> {
            if (hs[1] > 0) {
                overlay.hourlyAvgSpeed.put(h, round2(hs[0] / hs[1]));
                overlay.hourlyMaxSpeed.put(h, round2(hs[2]));
            } else if (hs[2] > 0) {
                overlay.hourlyMaxSpeed.put(h, round2(hs[2]));
            }
        });
        for (String vid : origTeleIds) {
            long pts = opCounts.byVehicle().getOrDefault(vid, 0L);
            double[] vv = vehicleVcu.get(vid);
            double alarmVehMax = alarmVehicleMaxSpeed.getOrDefault(vid, 0.0);
            if (pts == 0 && vv == null && alarmVehMax <= 0 && !overlay.vehicleMileages.containsKey(vid)) continue;
            long mov = vv != null && vv[6] > 0 ? Math.round(pts * (vv[1] / vv[6])) : pts;
            long overspd = vv != null && vv[6] > 0 ? Math.round(pts * (vv[5] / vv[6])) : 0L;
            var row = new LinkedHashMap<String, Object>();
            row.put("vehicleId", vid);
            row.put("points", pts);
            row.put("moving_points", mov);
            row.put("overspeed_points", overspd);
            row.put("moving_avg_speed", vv != null && vv[1] > 0 ? round2(vv[0] / vv[1]) : overlay.movingAvgSpeed);
            row.put("max_speed", round2(Math.max(vv != null ? vv[2] : 0.0, alarmVehMax)));
            row.put("avg_soc", vv != null && vv[4] > 0 ? round2(vv[3] / vv[4]) : overlay.avgSoc);
            overlay.vehicleTelemetryRows.add(row);
        }
        vehicleAlarmStats.forEach((vid, va) -> {
            var row = new LinkedHashMap<String, Object>();
            row.put("vehicleId", vid);
            row.put("totalAlarms", va[0]);
            row.put("totalFaults", va[1]);
            row.put("unprocessedAlarms", 0L);
            row.put("level3", va[2]);
            row.put("level2", va[3]);
            row.put("level1", va[4]);
            overlay.vehicleAlarmRows.add(row);
        });
        faultAggNums.forEach((key, agg) -> {
            String[] meta = faultAggMeta.getOrDefault(key, new String[] {"整车故障", "", key});
            var row = new LinkedHashMap<String, Object>();
            row.put("faultCode", meta.length > 2 ? meta[2] : key);
            row.put("canonicalCode", key);
            row.put("eventType", meta[0]);
            row.put("description", meta[1]);
            row.put("eventLevel", agg[2]);
            row.put("occurrences", agg[0]);
            row.put("vehicleCount", faultAggVehicles.getOrDefault(key, Set.of()).size());
            row.put("unprocessedCount", 0L);
            row.put("durationSeconds", agg[1]);
            overlay.faultCodes.add(row);
        });
        alarmTypeCounts.forEach((type, cnt) -> {
            var row = new LinkedHashMap<String, Object>();
            row.put("eventType", type);
            row.put("count", cnt);
            overlay.alarmTypes.add(row);
        });
        recentFaults.sort((a, b) -> b.getKey().compareTo(a.getKey()));
        recentFaults.stream().limit(12).forEach(e -> overlay.recentEvents.add(e.getValue()));
        return overlay;
    }

    private void mergeDailySpeedRows(List<Map<String, Object>> base, List<Map<String, Object>> extra) {
        if (extra.isEmpty()) return;
        Map<String, Map<String, Object>> byDate = new TreeMap<>();
        for (var row : base) {
            byDate.put(String.valueOf(row.get("business_date")), new LinkedHashMap<>(row));
        }
        for (var add : extra) {
            String d = String.valueOf(add.get("business_date"));
            var existing = byDate.get(d);
            if (existing == null) {
                byDate.put(d, new LinkedHashMap<>(add));
                continue;
            }
            long p1 = asLong(existing.get("points")), p2 = asLong(add.get("points"));
            double a1 = asDouble(existing.get("avg_speed")), a2 = asDouble(add.get("avg_speed"));
            long sumPts = p1 + p2;
            existing.put("points", sumPts);
            existing.put("avg_speed", sumPts > 0 ? round2((a1 * p1 + a2 * p2) / sumPts) : round2(Math.max(a1, a2)));
            existing.put("max_speed", round2(Math.max(asDouble(existing.get("max_speed")), asDouble(add.get("max_speed")))));
        }
        base.clear();
        base.addAll(byDate.values());
    }

    private void mergeHourlyProfile(
            List<Map<String, Object>> hourlyProfile,
            Map<Integer, Long> extraPoints,
            Map<Integer, Double> extraAvgSpeed,
            Map<Integer, Double> extraMaxSpeed,
            Map<Integer, Long> extraAlarms,
            Map<Integer, Long> extraFaults) {
        for (var slot : hourlyProfile) {
            int hour = asInt(slot.get("hour"));
            long p1 = asLong(slot.get("points"));
            long p2 = extraPoints.getOrDefault(hour, 0L);
            if (p2 > 0) {
                double a1 = asDouble(slot.get("avgSpeed"));
                double a2 = extraAvgSpeed.getOrDefault(hour, 0.0);
                slot.put("points", p1 + p2);
                slot.put("avgSpeed", round2((a1 * p1 + a2 * p2) / (p1 + p2)));
                slot.put("maxSpeed", round2(Math.max(asDouble(slot.get("maxSpeed")), extraMaxSpeed.getOrDefault(hour, 0.0))));
            }
            long addAlarms = extraAlarms.getOrDefault(hour, 0L);
            if (addAlarms > 0) slot.put("alarms", asLong(slot.get("alarms")) + addAlarms);
            long addFaults = extraFaults.getOrDefault(hour, 0L);
            if (addFaults > 0) slot.put("faults", asLong(slot.get("faults")) + addFaults);
        }
    }

    private void mergeFaultCodes(List<Map<String, Object>> base, List<Map<String, Object>> extra) {
        if (extra.isEmpty()) return;
        Map<String, Map<String, Object>> byCode = new LinkedHashMap<>();
        for (var row : base) {
            String key = FaultCodeCatalog.canonicalKey(String.valueOf(row.get("faultCode")));
            var copy = new LinkedHashMap<>(row);
            String desc = FaultCodeCatalog.resolveDescription(
                    String.valueOf(copy.get("faultCode")),
                    String.valueOf(copy.getOrDefault("description", "")));
            if (!desc.isBlank()) copy.put("description", desc);
            byCode.put(key, copy);
        }
        for (var add : extra) {
            String key = FaultCodeCatalog.canonicalKey(String.valueOf(add.get("faultCode")));
            var cur = byCode.get(key);
            if (cur == null) {
                byCode.put(key, new LinkedHashMap<>(add));
                continue;
            }
            cur.put("occurrences", asLong(cur.get("occurrences")) + asLong(add.get("occurrences")));
            cur.put("durationSeconds", asLong(cur.get("durationSeconds")) + asLong(add.get("durationSeconds")));
            cur.put("vehicleCount", asLong(cur.get("vehicleCount")) + asLong(add.get("vehicleCount")));
            cur.put("eventLevel", Math.max(asInt(cur.get("eventLevel")), asInt(add.get("eventLevel"))));
            String curDesc = String.valueOf(cur.getOrDefault("description", ""));
            if ((curDesc.isBlank() || curDesc.contains("未知故障")) && add.get("description") != null) {
                cur.put("description", add.get("description"));
            }
        }
        var sorted = new ArrayList<>(byCode.values());
        sorted.sort(Comparator.comparingLong((Map<String, Object> r) -> -asLong(r.get("occurrences")))
                .thenComparingLong(r -> -asLong(r.get("durationSeconds"))));
        base.clear();
        base.addAll(sorted.size() > 12 ? sorted.subList(0, 12) : sorted);
    }

    private void mergeAlarmTypes(List<Map<String, Object>> base, List<Map<String, Object>> extra) {
        if (extra.isEmpty()) return;
        Map<String, Long> byType = new LinkedHashMap<>();
        for (var row : base) byType.merge(String.valueOf(row.get("eventType")), asLong(row.get("count")), Long::sum);
        for (var row : extra) byType.merge(String.valueOf(row.get("eventType")), asLong(row.get("count")), Long::sum);
        var sorted = byType.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .limit(8)
                .map(e -> Map.<String, Object>of("eventType", e.getKey(), "count", e.getValue()))
                .toList();
        base.clear();
        base.addAll(sorted);
    }

    private void mergeRecentEvents(List<Map<String, Object>> base, List<Map<String, Object>> extra) {
        if (extra.isEmpty()) return;
        var merged = new ArrayList<>(base);
        merged.addAll(extra);
        merged.sort(Comparator.comparing((Map<String, Object> r) -> String.valueOf(r.getOrDefault("报警开始时间", ""))).reversed());
        base.clear();
        base.addAll(merged.size() > 12 ? merged.subList(0, 12) : merged);
    }

    private Double blendSoc(Double socA, long wA, Double socB, long wB) {
        if (socA == null) return socB;
        if (socB == null) return socA;
        return wA + wB > 0 ? round2((socA * wA + socB * wB) / (wA + wB)) : socA;
    }

    private Map<String, Long> extractAlarmStatTypes(Map<String, Object> row) {
        var types = new LinkedHashMap<String, Long>();
        for (var entry : row.entrySet()) {
            String key = entry.getKey();
            if (!key.endsWith("_name") || entry.getValue() == null) continue;
            String prefix = key.substring(0, key.length() - "_name".length());
            long cnt = Math.max(0L, Math.round(parseNum(row.get(prefix + "_count"))));
            if (cnt > 0) types.merge(String.valueOf(entry.getValue()), cnt, Long::sum);
        }
        return types;
    }

    private int parseFaultLevel(Object raw) {
        String s = String.valueOf(raw == null ? "" : raw);
        if (s.contains("三") || s.equals("3")) return 3;
        if (s.contains("二") || s.equals("2")) return 2;
        if (s.contains("一") || s.equals("1")) return 1;
        return 0;
    }

    private Instant parseBeijingTime(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return LocalDateTime.parse(raw.trim().replace(' ', 'T')).atZone(ZONE).toInstant();
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private List<ReportDeepDiveHelper.FaultItem> buildDeepFaultItems(
            RequestIdentity who,
            Map<String, Map<String, Object>> vehicles,
            List<String> ids,
            Set<String> origAlarmIds,
            OriginalProfileOverlay origOverlay,
            Map<String, String> baseFilters) {
        List<ReportDeepDiveHelper.FaultItem> items = new ArrayList<>();
        List<String> nativeAlarmCandidates = ids.stream().filter(id -> !origAlarmIds.contains(id)).toList();
        if (!nativeAlarmCandidates.isEmpty()) {
            var faultFilters = new LinkedHashMap<>(baseFilters);
            faultFilters.put("faultOnly", "true");
            List<Map<String, Object>> nativeRows;
            try {
                nativeRows = alarms.facts(who, new BusinessQueryBo(1, 20000, faultFilters));
            } catch (BusinessFault tooLarge) {
                nativeRows = alarmMapper.query(who.tenantId(), who.deptId(), faultFilters,
                                QueryWindow.from(faultFilters).from(), QueryWindow.from(faultFilters).to(), 5000, 0)
                        .stream()
                        .map(raw -> {
                            var m = new LinkedHashMap<String, Object>();
                            m.put("_id", raw.get("id"));
                            m.put("vehicleId", raw.get("vehicle_id"));
                            m.put("车辆", raw.get("plate_no"));
                            m.put("组织名称", "");
                            m.put("能源类型", raw.get("energy_type"));
                            m.put("报警等级", raw.get("event_level"));
                            m.put("故障码", raw.get("fault_code"));
                            m.put("故障描述", FaultCodeCatalog.resolveDescription(
                                    Objects.toString(raw.get("fault_code"), ""),
                                    Objects.toString(raw.get("description"), "")));
                            m.put("报警类型", raw.get("event_type"));
                            Instant s = raw.get("started_at") instanceof java.sql.Timestamp ts ? ts.toInstant() : Instant.now();
                            Instant e = raw.get("ended_at") instanceof java.sql.Timestamp ts ? ts.toInstant() : Instant.now();
                            m.put("报警开始时间", s);
                            m.put("持续时长(秒)", Duration.between(s, e).toSeconds());
                            m.put("处理状态", raw.get("handle_state"));
                            return (Map<String, Object>) m;
                        })
                        .toList();
            }
            Set<String> nativeSet = Set.copyOf(nativeAlarmCandidates);
            for (var r : nativeRows) {
                String vid = String.valueOf(r.getOrDefault("vehicleId", ""));
                if (!nativeSet.contains(vid)) continue;
                var asset = vehicles.getOrDefault(vid, Map.of());
                String rawCode = Objects.toString(r.get("原始故障码"), Objects.toString(r.get("故障码"), "")).trim();
                String canonical = FaultCodeCatalog.canonicalKey(rawCode);
                String decCode = FaultCodeCatalog.decimalCode(rawCode);
                String displayCode = !decCode.isEmpty() && !decCode.equals(rawCode) ? rawCode + " (" + decCode + ")" : rawCode;
                String name = FaultCodeCatalog.resolveDescription(
                        rawCode,
                        Objects.toString(r.get("故障描述"), Objects.toString(r.get("报警描述"), Objects.toString(r.get("报警类型"), ""))));
                if (name.isBlank()) name = Objects.toString(r.get("报警类型"), "整车故障");
                int lvl = parseFaultLevel(r.get("报警等级"));
                var dictEntry = FaultCodeCatalog.lookup(rawCode);
                if (lvl == 0 && dictEntry != null) lvl = FaultCodeCatalog.levelNumber(dictEntry, lvl);
                Instant startedAt = r.get("报警开始时间") instanceof Instant ins ? ins : Instant.now();
                long dur = Math.max(0L, Math.round(parseNum(r.get("持续时长(秒)"))));
                items.add(new ReportDeepDiveHelper.FaultItem(
                        Objects.toString(r.get("_id"), ""),
                        vid,
                        Objects.toString(r.get("车辆"), Objects.toString(asset.get("车牌号"), vid)),
                        Objects.toString(r.get("组织名称"), Objects.toString(asset.get("组织名称"), "—")),
                        Objects.toString(r.get("能源类型"), Objects.toString(asset.get("能源类型"), "—")),
                        lvl,
                        rawCode,
                        displayCode,
                        canonical,
                        name,
                        FaultCodeCatalog.mechanism(rawCode),
                        FaultCodeCatalog.isCatalogued(rawCode),
                        startedAt,
                        dur,
                        Objects.toString(r.get("处理状态"), "UNPROCESSED")));
            }
        }
        if (origOverlay != null) items.addAll(origOverlay.faultItems);
        return items;
    }

    private Map<String, Map<LocalDate, ReportDeepDiveHelper.DailyVehicleOps>> buildDailyOpsMatrix(
            RequestIdentity who,
            List<String> ids,
            Map<String, Map<String, Object>> vehicles,
            List<TelemetryMapper.MileageTrendRow> mileageRows,
            OriginalProfileOverlay origOverlay,
            QueryWindow window) {
        Map<String, Map<LocalDate, ReportDeepDiveHelper.DailyVehicleOps>> matrix = new HashMap<>();
        Set<String> nativeCandidates = new LinkedHashSet<>(ids);
        if (origOverlay != null) {
            origOverlay.dailyOps.forEach((vid, dayMap) -> {
                nativeCandidates.remove(vid);
                dayMap.forEach((day, src) -> {
                    var dst = matrix.computeIfAbsent(vid, unused -> new HashMap<>())
                            .computeIfAbsent(day, unused -> new ReportDeepDiveHelper.DailyVehicleOps());
                    dst.mileageKm += src.mileageKm;
                    dst.energyKwh += src.energyKwh;
                    dst.energyObserved |= src.energyObserved;
                    dst.chargeKwh += src.chargeKwh;
                    dst.chargeCount += src.chargeCount;
                    dst.drivingMinutes += src.drivingMinutes;
                    dst.idleStandingMinutes += src.idleStandingMinutes;
                    dst.acMinutes += src.acMinutes;
                    dst.online = dst.online || src.online;
                });
            });
        }
        for (var mr : mileageRows) {
            var asset = vehicles.get(mr.vehicleId());
            if (asset == null) continue;
            boolean gpsPlan = "GPS里程".equals(asset.get("里程方案"));
            BigDecimal delta = gpsPlan ? mr.gpsMileage() : mr.dashboardMileage();
            if (origOverlay == null || !origOverlay.dailyOps.containsKey(mr.vehicleId()) || gpsPlan) {
                var dst = matrix.computeIfAbsent(mr.vehicleId(), unused -> new HashMap<>())
                        .computeIfAbsent(mr.businessDate(), unused -> new ReportDeepDiveHelper.DailyVehicleOps());
                if (delta != null) dst.mileageKm += Math.max(0.0, delta.doubleValue());
                if (gpsPlan ? mr.gpsObserved() : mr.dashboardObserved()) dst.online = true;
            }
        }
        if (!nativeCandidates.isEmpty()) {
            for (var op : telemetryMapper.dailyOpsSummary(
                    who.tenantId(), who.deptId(), List.copyOf(nativeCandidates), window.from(), window.to())) {
                var dst = matrix.computeIfAbsent(op.vehicleId(), unused -> new HashMap<>())
                        .computeIfAbsent(op.businessDate(), unused -> new ReportDeepDiveHelper.DailyVehicleOps());
                dst.energyKwh += Math.max(0.0, op.consumedKwh().doubleValue());
                dst.energyObserved |= op.energyObserved();
                dst.chargeKwh += Math.max(0.0, op.chargedKwh().doubleValue());
                dst.chargeCount += op.chargeCount();
                dst.drivingMinutes += op.drivingMinutes();
                dst.idleStandingMinutes += op.parkingMinutes();
                dst.acMinutes += op.acMinutes();
                dst.online = true;
            }
        }
        return matrix;
    }

    private double parseNum(Object val) {
        Double parsed = parseNullableNum(val);
        return parsed == null ? 0.0 : parsed;
    }

    private Double parseNullableNum(Object val) {
        if (val instanceof Number n) return n.doubleValue();
        if (val instanceof String s) {
            String trimmed = s.trim();
            if (trimmed.matches("^-?\\d+(\\.\\d+)?$")) {
                try {
                    return Double.parseDouble(trimmed);
                } catch (NumberFormatException ignored) {
                    return null;
                }
            }
        }
        return null;
    }
}
