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
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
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

    /** 所有读模型经领域服务或Mapper读取，不使用前端种子或静态演示趋势。 */
    public ReportService(
            TelemetryService telemetry,
            TelemetryMapper telemetryMapper,
            FleetMapper fleet,
            AssetReadMapper assets,
            AlarmEventService alarms,
            AlarmEventMapper alarmMapper,
            MonitoringService monitoring) {
        this.telemetry = telemetry;
        this.telemetryMapper = telemetryMapper;
        this.fleet = fleet;
        this.assets = assets;
        this.alarms = alarms;
        this.alarmMapper = alarmMapper;
        this.monitoring = monitoring;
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
        if (report.equals("charge")) return charges(data, query);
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
        if (report.equals("running") && query.value("显示未运行车辆").equals("true")) {
            var seen =
                    rows.stream()
                            .map(row -> String.valueOf(row.get("vehicleId")))
                            .collect(Collectors.toSet());
            for (var entry : data.vehicles().entrySet())
                if (!seen.contains(entry.getKey())) {
                    var row = new LinkedHashMap<>(entry.getValue());
                    row.put("运行时长", "未知");
                    row.put("数据完整性", "当前区间无有效定位，不能认定为零里程");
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
        profile.put("vehicleId", focusVehicleId);
        profile.put("vehicleIds", List.copyOf(requestedIds));
        profile.put("vehicleCount", vehicles.size());
        profile.put("from", window.from().atZone(ZONE).toLocalDate().toString());
        profile.put("to", window.to().minusSeconds(1).atZone(ZONE).toLocalDate().toString());
        profile.put("generatedAt", Instant.now().toString());
        if (!focusVehicleId.isBlank() && vehicles.containsKey(focusVehicleId)) {
            profile.put("vehicle", vehicles.get(focusVehicleId));
        }
        if (vehicles.isEmpty()) {
            profile.put("summary", Map.of("totalMileage", 0.0, "totalPoints", 0L, "totalAlarms", 0L, "totalFaults", 0L));
            profile.put("dailyMileage", List.of());
            profile.put("dailySpeed", List.of());
            profile.put("speedBuckets", List.of());
            profile.put("faultCodes", List.of());
            profile.put("alarmTypes", List.of());
            profile.put("recentEvents", List.of());
            profile.put("highlights", List.of("当前筛选范围内未找到有权限访问的车辆。"));
            profile.put("suggestions", List.of("请确认所选车辆或组织范围是否正确。"));
            return profile;
        }
        List<String> ids = List.copyOf(vehicles.keySet());
        var dailyMileage = new TreeMap<LocalDate, BigDecimal>();
        var observedVehicles = new TreeMap<LocalDate, Integer>();
        var receivedVehicles = new TreeMap<LocalDate, Integer>();
        var mileageRows = telemetryMapper.mileageTrend(who.tenantId(), who.deptId(), ids, window.from(), window.to());
        for (var row : mileageRows) {
            var asset = vehicles.get(row.vehicleId());
            if (asset == null) continue;
            var delta =
                    "GPS里程".equals(asset.get("里程方案"))
                            ? row.gpsMileage()
                            : row.dashboardMileage();
            dailyMileage.merge(row.businessDate(), delta == null ? BigDecimal.ZERO : delta, BigDecimal::add);
            receivedVehicles.merge(row.businessDate(), 1, Integer::sum);
            boolean gps = "GPS里程".equals(asset.get("里程方案"));
            if (gps ? row.gpsObserved() : row.dashboardObserved()) {
                observedVehicles.merge(row.businessDate(), 1, Integer::sum);
            }
        }
        double totalMileage =
                dailyMileage.values().stream()
                        .reduce(BigDecimal.ZERO, BigDecimal::add)
                        .setScale(2, RoundingMode.HALF_UP)
                        .doubleValue();
        var telemetrySummary =
                telemetryMapper.speedAndEnergySummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var speedTrendRows =
                telemetryMapper.dailySpeedTrend(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var alarmOverview =
                alarmMapper.alarmOverview(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to());
        var faultCodes =
                alarmMapper.faultCodeSummary(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to(), 12);
        var alarmTypes =
                alarmMapper.alarmTypeBreakdown(
                        who.tenantId(), who.deptId(), ids, window.from(), window.to(), 8);
        var recentFilters = new LinkedHashMap<>(query.filters());
        recentFilters.putIfAbsent("from", profile.get("from").toString());
        recentFilters.putIfAbsent("to", profile.get("to").toString());
        var recentEvents =
                alarms.query(who, new BusinessQueryBo(1, 30, recentFilters)).rows().stream()
                        .filter(row -> vehicles.containsKey(String.valueOf(row.get("vehicleId"))))
                        .limit(12)
                        .toList();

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

        long totalPoints = asLong(telemetrySummary.get("total_points"));
        long movingPoints = asLong(telemetrySummary.get("moving_points"));
        long idlePoints = asLong(telemetrySummary.get("idle_points"));
        long parkedPoints = asLong(telemetrySummary.get("parked_points"));
        long acPoints = asLong(telemetrySummary.get("ac_points"));
        long overspeedPoints = asLong(telemetrySummary.get("overspeed_points"));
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
        double idleRate = totalPoints > 0 ? round2(100.0 * idlePoints / totalPoints) : 0.0;
        double overspeedRate = totalPoints > 0 ? round2(100.0 * overspeedPoints / totalPoints) : 0.0;
        double acUsageRate = totalPoints > 0 ? round2(100.0 * acPoints / totalPoints) : 0.0;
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
                        "level0", asLong(alarmOverview.get("level0"))));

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
        var hourlyProfile = buildHourlyProfile(hourlyTelemetryRows, hourlyAlarmRows);
        var vehicleRanking =
                buildVehicleRanking(vehicles, vehicleMileages, vehicleTelemetryRows, vehicleAlarmRows);
        var dailyAlarmsList =
                dailyAlarmRows.stream()
                        .map(
                                row ->
                                        Map.<String, Object>of(
                                                "date", String.valueOf(row.get("business_date")),
                                                "alarms", asLong(row.get("alarms")),
                                                "faults", asLong(row.get("faults"))))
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
            int observed = observedVehicles.getOrDefault(day, 0);
            boolean fullDate = !day.isAfter(completedThrough)
                    && !day.atStartOfDay(ZONE).toInstant().isBefore(window.from());
            String status = !fullDate ? "incomplete" : observed == 0 ? "missing"
                    : observed < ids.size() ? "partial" : "observed";
            mileageCoverage.add(Map.of("date", day.toString(), "status", status,
                    "vehiclesWithMileage", observed, "vehiclesWithTelemetry", receivedVehicles.getOrDefault(day, 0),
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
                        Map.of("label", "0 (停车/怠速)", "count", asLong(telemetrySummary.get("bucket_zero"))),
                        Map.of("label", "1-30 km/h", "count", asLong(telemetrySummary.get("bucket_low"))),
                        Map.of("label", "30-60 km/h", "count", asLong(telemetrySummary.get("bucket_mid"))),
                        Map.of("label", "60-80 km/h", "count", asLong(telemetrySummary.get("bucket_high"))),
                        Map.of("label", ">80 km/h", "count", asLong(telemetrySummary.get("bucket_overspeed")))));
        profile.put("hourlyProfile", hourlyProfile);
        profile.put("vehicleRanking", vehicleRanking);
        profile.put("prediction", prediction);
        profile.put("faultCodes", faultCodes);
        profile.put("alarmTypes", alarmTypes);
        profile.put("recentEvents", recentEvents);
        String subsystem = query.value("subsystem");
        if (!subsystem.isBlank()) {
            profile.put(
                    "subsystemAnalysis",
                    buildSubsystemAnalysis(
                            who,
                            ids,
                            vehicles,
                            subsystem,
                            query.value("signalField"),
                            profile.get("from").toString(),
                            profile.get("to").toString()));
        }
        populateInsights(profile, summary, faultCodes, vehicles.size());
        return profile;
    }

    private Map<String, Object> buildSubsystemAnalysis(
            RequestIdentity who,
            List<String> ids,
            Map<String, Map<String, Object>> vehicles,
            String subsystemRaw,
            String signalField,
            String fromDate,
            String toDate) {
        String systemPath = DbcSystem.resolve(subsystemRaw).path();
        List<Map<String, Object>> collected = new ArrayList<>();
        if (ids.size() <= 8) {
            for (String vid : ids) {
                var page =
                        telemetry.signals(
                                who,
                                systemPath,
                                new BusinessQueryBo(
                                        1, 60, Map.of("vehicleId", vid, "from", fromDate, "to", toDate)));
                collected.addAll(page.rows());
            }
        } else {
            var page =
                    telemetry.signals(
                            who,
                            systemPath,
                            new BusinessQueryBo(1, 200, Map.of("from", fromDate, "to", toDate)));
            for (var row : page.rows()) {
                if (vehicles.containsKey(String.valueOf(row.get("vehicleId")))) {
                    collected.add(row);
                }
            }
        }
        collected.sort(Comparator.comparing(row -> String.valueOf(row.getOrDefault("数据时间", ""))));

        Set<String> metaKeys = Set.of("_id", "vehicleId", "车牌号", "生产序号", "数据时间", "source");
        Set<String> availableFields = new LinkedHashSet<>();
        Map<String, List<Map<String, Object>>> numericSamples = new LinkedHashMap<>();
        Map<String, List<String>> stateSamples = new LinkedHashMap<>();

        for (var row : collected) {
            String time = String.valueOf(row.getOrDefault("数据时间", ""));
            String vid = String.valueOf(row.getOrDefault("vehicleId", ""));
            String plate = String.valueOf(row.getOrDefault("车牌号", vid));
            for (var entry : row.entrySet()) {
                String key = entry.getKey();
                if (metaKeys.contains(key) || entry.getValue() == null) continue;
                availableFields.add(key);
                Object val = entry.getValue();
                Double numeric = parseNumericValue(val);
                if (numeric != null) {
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
                        stateSamples.computeIfAbsent(key, ignored -> new ArrayList<>()).add(text);
                    }
                }
            }
        }

        List<Map<String, Object>> numericSignals = new ArrayList<>();
        for (var entry : numericSamples.entrySet()) {
            var pts = entry.getValue();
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
            stat.put("field", entry.getKey());
            stat.put("count", pts.size());
            stat.put("first", round2(first));
            stat.put("last", round2(last));
            stat.put("delta", round2(last - first));
            stat.put("min", round2(min));
            stat.put("max", round2(max));
            stat.put("avg", round2(sum / pts.size()));
            stat.put("range", round2(max - min));
            numericSignals.add(stat);
        }
        numericSignals.sort(Comparator.comparingDouble((Map<String, Object> s) -> -Math.abs(asDouble(s.get("range")))));

        List<Map<String, Object>> stateSignals = new ArrayList<>();
        for (var entry : stateSamples.entrySet()) {
            var vals = entry.getValue();
            Map<String, Long> counts = new LinkedHashMap<>();
            int transitions = 0;
            String prev = null;
            for (String v : vals) {
                counts.merge(v, 1L, Long::sum);
                if (prev != null && !prev.equals(v)) transitions++;
                prev = v;
            }
            var topValues =
                    counts.entrySet().stream()
                            .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                            .limit(5)
                            .map(e -> Map.<String, Object>of("value", e.getKey(), "count", e.getValue()))
                            .toList();
            Map<String, Object> stat = new LinkedHashMap<>();
            stat.put("field", entry.getKey());
            stat.put("count", vals.size());
            stat.put("distinctCount", counts.size());
            stat.put("transitions", transitions);
            stat.put("topValues", topValues);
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
                focused.put("points", numericSamples.get(targetField));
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
        result.put("sampleCount", collected.size());
        result.put("availableFields", List.copyOf(availableFields));
        result.put("numericSignals", numericSignals.size() > 16 ? numericSignals.subList(0, 16) : numericSignals);
        result.put("stateSignals", stateSignals.size() > 16 ? stateSignals.subList(0, 16) : stateSignals);
        result.put("focusedSignal", focused);
        return result;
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
            hours.add(
                    Map.of(
                            "hour", hour,
                            "label", String.format(Locale.ROOT, "%02d:00", hour),
                            "points", asLong(t.get("points")),
                            "avgSpeed", round2(asDouble(t.get("avg_speed"))),
                            "maxSpeed", round2(asDouble(t.get("max_speed"))),
                            "alarms", asLong(a.get("alarmCount")),
                            "faults", asLong(a.get("faultCount"))));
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
        long totalAlarms = asLong(summary.get("totalAlarms"));
        long totalFaults = asLong(summary.get("totalFaults"));
        long unprocessed = asLong(summary.get("unprocessedAlarms"));
        double maxSpeed = asDouble(summary.get("maxSpeed"));
        double movingAvg = asDouble(summary.get("movingAvgSpeed"));

        highlights.add(
                String.format(
                        Locale.ROOT,
                        "统计范围覆盖 %d 辆授权车辆，累计记录有效遥测 %d 条，行驶里程 %.2f km。",
                        vehicleCount,
                        totalPoints,
                        totalMileage));
        if (totalPoints > 0) {
            highlights.add(
                    String.format(
                            Locale.ROOT,
                            "行驶工况平均车速 %.2f km/h，最高车速 %.2f km/h。",
                            movingAvg,
                            maxSpeed));
        } else {
            highlights.add("当前数据库时间窗口内暂无有效实时遥测采样点。");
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
            totals.hasMileage = valid.size() > 1;
            for (int index = 1; index < valid.size(); index++) {
                var a = valid.get(index - 1);
                var b = valid.get(index);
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
        row.put("最后GPS时间", last.recordedAt());
        row.put("最后上线时间", last.recordedAt());
        row.put("最后地理位置", last.longitude() + "," + last.latitude());
        return row;
    }

    /** 报警统计每车一行，各类型计数和百公里次数均来自同一事件集。 */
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
        for (var entry : groups.entrySet()) {
            var asset = data.vehicles().get(entry.getKey());
            if (asset == null) continue;
            var row = new LinkedHashMap<>(asset);
            var totals = TelemetryTotals.calculate(points.getOrDefault(entry.getKey(), List.of()));
            var counts = counts(entry.getValue());
            row.putAll(counts);
            row.put("报警次数", entry.getValue().size());
            row.put("报警总数", entry.getValue().size());
            row.put("总里程(km)", totals.hasMileage ? totals.mileage : null);
            row.put(
                    "百公里报警次数",
                    rate(entry.getValue().size(), totals.hasMileage ? totals.mileage : null));
            rows.add(row);
        }
        rows.sort(Comparator.comparingLong(row -> -((Number) row.get("报警次数")).longValue()));
        var page = telemetry.page(rows, query);
        Map<String, Long> types = new TreeMap<>(), trend = new TreeMap<>();
        for (var event : events) {
            types.merge(String.valueOf(event.get("报警类型")), 1L, Long::sum);
            trend.merge(
                    ((Instant) event.get("报警开始时间")).atZone(ZONE).toLocalDate().toString(),
                    1L,
                    Long::sum);
        }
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
                        events.size()));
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
        var rows = new ArrayList<Map<String, Object>>();
        for (var snapshot : snapshots) {
            String id = String.valueOf(snapshot.get("id"));
            if (!query.value("vehicleId").isEmpty() && !query.value("vehicleId").equals(id))
                continue;
            var row = new LinkedHashMap<String, Object>(metadata.getOrDefault(id, Map.of()));
            if (!matches(row, query.filters())) continue;
            Object at = snapshot.get("recordedAt");
            Long seconds =
                    at instanceof Instant instant
                            ? Math.max(0, Duration.between(instant, Instant.now()).toSeconds())
                            : null;
            String days = query.value("离线天数");
            if (!days.isEmpty()
                    && (seconds == null
                            || seconds < Long.parseLong(days.replace("天以上", "")) * 86400)) continue;
            row.put("状态", snapshot.get("status"));
            row.put("最后GPS时间", at);
            row.put("离线时长", seconds == null ? null : duration(seconds));
            row.put(
                    "最后地理位置",
                    snapshot.get("longitude") == null
                            ? null
                            : snapshot.get("longitude") + "," + snapshot.get("latitude"));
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
    private BusinessPageVo charges(ReportData data, BusinessQueryBo query) {
        var rows = new ArrayList<Map<String, Object>>();
        for (var group :
                data.points().stream()
                        .collect(Collectors.groupingBy(TelemetrySample::vehicleId))
                        .values()) {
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
        if (!query.value("充电类型").isEmpty())
            rows.removeIf(row -> !query.value("充电类型").equals(row.get("充电类型")));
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
        row.put("日期", end.recordedAt().atZone(ZONE).toLocalDate());
        row.put("开始时间", gap ? null : start.recordedAt());
        row.put("结束时间", gap ? null : end.recordedAt());
        row.put("开始SOC(%)", gap ? null : start.soc());
        row.put("结束SOC(%)", end.soc());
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
}
