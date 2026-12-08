package com.wisdommotor.gbos.mapper.business.telemetry;

import com.wisdommotor.gbos.domain.business.telemetry.TelemetrySample;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;

import javax.sql.DataSource;

/** 遥测SQL只负责受范围约束的事实持久化与区间读取，不计算驾驶评分或能耗。 */
@Repository
public class TelemetryMapper {
    private static final Pattern PORTABLE_EVENT_KEY = Pattern.compile("[a-zA-Z0-9._:-]+");
    private static final String UPDATE_LATEST = "UPDATE gb2_vehicle_location_snapshot SET"
            + " event_key=:event,recorded_at=:at,longitude=:lon,latitude=:lat,speed=:speed,"
            + "soc=:soc,mileage=:mileage,acc_on=:acc,source=:source"
            + " WHERE tenant_id=:tenant AND vehicle_id=:vehicle"
            + " AND (recorded_at<:at OR (recorded_at=:at AND event_key<:event))";
    private static final String INSERT_LATEST = "INSERT IGNORE INTO gb2_vehicle_location_snapshot"
            + "(tenant_id,dept_id,vehicle_id,event_key,recorded_at,longitude,latitude,speed,soc,mileage,acc_on,source)"
            + " VALUES(:tenant,:dept,:vehicle,:event,:at,:lon,:lat,:speed,:soc,:mileage,:acc,:source)";

    public record Event(String vehicle, String key) {
        public Event {
            key = key.toLowerCase(Locale.ROOT);
        }
    }
    public static boolean isPortableEventKey(String key) {
        return PORTABLE_EVENT_KEY.matcher(key).matches();
    }
    public record Point(TelemetrySampleBo sample, String signals) {}
    private final NamedParameterJdbcTemplate jdbc;
    private final com.fasterxml.jackson.databind.ObjectMapper json;

    /** 使用共享数据源和序列化器，避免Mapper依赖Service。 */
    public TelemetryMapper(
            DataSource dataSource, com.fasterxml.jackson.databind.ObjectMapper json) {
        this.jdbc = new NamedParameterJdbcTemplate(dataSource);
        this.json = json;
    }

    /** 同一车辆/事件键只持久化一次；重复传输交给唯一键判定。 */
    public void insert(String tenant, Long dept, List<Point> points) {
        if (points.isEmpty()) return;
        var batch = points.stream().map(point -> {
            var value = point.sample();
            return scope(tenant, dept)
                        .addValue("vehicle", value.vehicleId())
                        .addValue("event", value.eventKey())
                        .addValue("at", Timestamp.from(value.recordedAt()))
                        .addValue("lon", value.longitude())
                        .addValue("lat", value.latitude())
                        .addValue("speed", value.speed())
                        .addValue("soc", value.soc(), Types.DOUBLE)
                        .addValue("mileage", value.mileage(), Types.DECIMAL)
                        .addValue("consumed", value.consumedKwh(), Types.DECIMAL)
                        .addValue("charged", value.chargedKwh(), Types.DECIMAL)
                        .addValue("acc", value.accOn())
                        .addValue("ac", value.acOn())
                        .addValue("setTemp", value.setTemperature(), Types.DOUBLE)
                        .addValue("cabinTemp", value.cabinTemperature(), Types.DOUBLE)
                        .addValue("valid", value.valid())
                        .addValue("drift", value.drift())
                        .addValue("source", value.source())
                        .addValue("signals", point.signals());
        }).toArray(SqlParameterSource[]::new);
        jdbc.batchUpdate(
                "INSERT INTO"
                    + " gb2_telemetry(tenant_id,dept_id,vehicle_id,event_key,recorded_at,longitude,latitude,speed,soc,mileage,consumed_kwh,charged_kwh,acc_on,ac_on,set_temperature,cabin_temperature,valid,drift,source,signals_json)"
                    + " VALUES(:tenant,:dept,:vehicle,:event,:at,:lon,:lat,:speed,:soc,:mileage,:consumed,:charged,:acc,:ac,:setTemp,:cabinTemp,:valid,:drift,:source,:signals)",
                batch);
    }

    /** 事务内维护每车最新有效定位；先 UPDATE 再 INSERT IGNORE，避免 ODKU 赋值顺序陷阱。 */
    public void upsertLatest(String tenant, Long dept, List<TelemetrySampleBo> samples) {
        if (samples.isEmpty()) return;
        var latest = new LinkedHashMap<String, TelemetrySampleBo>();
        for (var sample : samples) {
            if (!sample.valid() || sample.drift()) continue;
            latest.merge(sample.vehicleId(), sample,
                    (stored, candidate) -> newer(candidate, stored) ? candidate : stored);
        }
        if (latest.isEmpty()) return;
        var batch = latest.values().stream().map(sample -> scope(tenant, dept)
                .addValue("vehicle", sample.vehicleId())
                .addValue("event", sample.eventKey())
                .addValue("at", Timestamp.from(sample.recordedAt()))
                .addValue("lon", sample.longitude())
                .addValue("lat", sample.latitude())
                .addValue("speed", sample.speed())
                .addValue("soc", sample.soc(), Types.DOUBLE)
                .addValue("mileage", sample.mileage(), Types.DECIMAL)
                .addValue("acc", sample.accOn())
                .addValue("source", sample.source())).toArray(SqlParameterSource[]::new);
        jdbc.batchUpdate(UPDATE_LATEST, batch);
        jdbc.batchUpdate(INSERT_LATEST, batch);
    }

    private boolean newer(TelemetrySampleBo candidate, TelemetrySampleBo stored) {
        int time = candidate.recordedAt().compareTo(stored.recordedAt());
        if (time != 0) return time > 0;
        return candidate.eventKey().toLowerCase(Locale.ROOT)
                .compareTo(stored.eventKey().toLowerCase(Locale.ROOT)) > 0;
    }

    /** 通过唯一业务键检查重传；资产行锁保证同一车辆内串行化幂等判断。 */
    public Set<Event> existing(String tenant, Long dept, Set<String> vehicles, Set<String> events) {
        var found = new HashSet<Event>();
        jdbc.query("SELECT vehicle_id,event_key FROM gb2_telemetry WHERE tenant_id=:tenant AND dept_id=:dept"
                + " AND vehicle_id IN (:vehicles) AND event_key IN (:events)",
                scope(tenant, dept).addValue("vehicles", vehicles).addValue("events", events), row -> {
                    found.add(new Event(row.getString("vehicle_id"), row.getString("event_key")));
                });
        return found;
    }

    public boolean exists(String tenant, Long dept, String vehicle, String event) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM gb2_telemetry WHERE"
                        + " tenant_id=:tenant AND dept_id=:dept AND vehicle_id=:vehicle AND event_key=:event)",
                scope(tenant, dept).addValue("vehicle", vehicle).addValue("event", event), Boolean.class));
    }

    /** 有界区间查询支持乱序上报，统一按设备时间而非接收时间排序。 */
    public List<TelemetrySample> range(
            String tenant, Long dept, String vehicle, Instant from, Instant to, int limit) {
        var args =
                scope(tenant, dept)
                        .addValue("vehicle", vehicle)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to))
                        .addValue("limit", limit);
        return jdbc.query(
                "SELECT * FROM gb2_telemetry WHERE tenant_id=:tenant AND dept_id=:dept AND"
                        + " (:vehicle='' OR vehicle_id=:vehicle) AND recorded_at>=:from AND"
                        + " recorded_at<:to ORDER BY recorded_at,event_key LIMIT :limit",
                args,
                this::sample);
    }

    public record MileageTrendRow(
            String vehicleId, java.time.LocalDate businessDate,
            java.math.BigDecimal dashboardMileage, java.math.BigDecimal gpsMileage,
            boolean dashboardObserved, boolean gpsObserved) {}
    private record MileagePoint(
            LocalDate businessDate, Instant recordedAt, String eventKey,
            BigDecimal mileage, Double longitude, Double latitude, boolean valid) {}

    private static final class MileageAcc {
        BigDecimal dashboard = BigDecimal.ZERO;
        double gpsMeters = 0.0;
        boolean dashboardObserved;
        boolean gpsObserved;
    }

    /** 按租户与授权车辆单趟读取非漂移遥测并在应用侧按车分拣计算仪表与GPS里程，避免数据库CTE窗口排序放大开销。 */
    public List<MileageTrendRow> mileageTrend(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                scope(tenant, dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        Map<String, List<MileagePoint>> byVehicle = jdbc.query(
                """
                SELECT vehicle_id, DATE(recorded_at) AS business_date,
                       recorded_at, event_key, mileage, longitude, latitude, valid
                FROM gb2_telemetry
                WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id IN(:vehicles)
                  AND recorded_at>=:from AND recorded_at<:to AND drift=false
                """,
                args,
                rs -> {
                    Map<String, List<MileagePoint>> grouped = new HashMap<>();
                    while (rs.next()) {
                        String vid = rs.getString("vehicle_id");
                        LocalDate businessDate = rs.getDate("business_date").toLocalDate();
                        Instant recordedAt = rs.getTimestamp("recorded_at").toInstant();
                        String eventKey = rs.getString("event_key");
                        BigDecimal mileage = rs.getBigDecimal("mileage");
                        Double lon = nullableDouble(rs.getObject("longitude"));
                        Double lat = nullableDouble(rs.getObject("latitude"));
                        boolean valid = rs.getBoolean("valid");
                        grouped.computeIfAbsent(vid, ignored -> new ArrayList<>())
                                .add(new MileagePoint(businessDate, recordedAt, eventKey, mileage, lon, lat, valid));
                    }
                    return grouped;
                });
        if (byVehicle == null || byVehicle.isEmpty()) return List.of();

        Comparator<MileagePoint> pointOrder =
                Comparator.comparing(MileagePoint::recordedAt).thenComparing(MileagePoint::eventKey);
        var aggregated = new TreeMap<LocalDate, TreeMap<String, MileageAcc>>();
        for (var entry : byVehicle.entrySet()) {
            String vehicleId = entry.getKey();
            var points = entry.getValue();
            points.sort(pointOrder);
            MileagePoint previous = null;
            for (var current : points) {
                var acc =
                        aggregated
                                .computeIfAbsent(current.businessDate(), ignored -> new TreeMap<>())
                                .computeIfAbsent(vehicleId, ignored -> new MileageAcc());
                if (previous != null
                        && previous.businessDate().equals(current.businessDate())
                        && current.recordedAt().isAfter(previous.recordedAt())) {
                    if (previous.mileage() != null
                            && current.mileage() != null
                            && current.mileage().compareTo(previous.mileage()) >= 0) {
                        acc.dashboardObserved = true;
                        acc.dashboard = acc.dashboard.add(current.mileage().subtract(previous.mileage()));
                    }
                    if (previous.valid()
                            && current.valid()
                            && previous.longitude() != null
                            && previous.latitude() != null
                            && current.longitude() != null
                            && current.latitude() != null
                            && ChronoUnit.SECONDS.between(previous.recordedAt(), current.recordedAt()) <= 300) {
                        acc.gpsObserved = true;
                        acc.gpsMeters +=
                                haversineMeters(
                                        previous.latitude(),
                                        previous.longitude(),
                                        current.latitude(),
                                        current.longitude());
                    }
                }
                previous = current;
            }
        }
        var rows = new ArrayList<MileageTrendRow>();
        for (var dateEntry : aggregated.entrySet()) {
            LocalDate businessDate = dateEntry.getKey();
            for (var vehicleEntry : dateEntry.getValue().entrySet()) {
                var acc = vehicleEntry.getValue();
                rows.add(
                        new MileageTrendRow(
                                vehicleEntry.getKey(),
                                businessDate,
                                acc.dashboard,
                                BigDecimal.valueOf(acc.gpsMeters / 1000.0),
                                acc.dashboardObserved, acc.gpsObserved));
            }
        }
        return rows;
    }

    public record DailyOpsRow(
            String vehicleId,
            LocalDate businessDate,
            BigDecimal consumedKwh,
            BigDecimal chargedKwh,
            int chargeCount,
            double drivingMinutes,
            double parkingMinutes,
            double idleMinutes,
            double acMinutes,
            boolean energyObserved) {}

    private record OpsPoint(
            Instant recordedAt,
            String eventKey,
            double speed,
            boolean accOn,
            boolean acOn,
            BigDecimal consumedKwh,
            BigDecimal chargedKwh) {}

    private static final class OpsAcc {
        BigDecimal consumed = BigDecimal.ZERO;
        BigDecimal charged = BigDecimal.ZERO;
        boolean energyObserved;
        int chargeCount;
        double drivingMin;
        double parkingMin;
        double idleMin;
        double acMin;
    }

    /** 按租户与授权车辆单趟聚合每日能耗、充电与行驶/待机时长，避免全量 TelemetrySample 进内存。 */
    public List<DailyOpsRow> dailyOpsSummary(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                scope(tenant, dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        Map<String, List<OpsPoint>> byVehicle = jdbc.query(
                """
                SELECT vehicle_id, recorded_at, event_key, speed, acc_on, ac_on, consumed_kwh, charged_kwh
                FROM gb2_telemetry
                WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id IN(:vehicles)
                  AND recorded_at>=:from AND recorded_at<:to AND drift=false
                """,
                args,
                rs -> {
                    Map<String, List<OpsPoint>> grouped = new HashMap<>();
                    while (rs.next()) {
                        grouped.computeIfAbsent(rs.getString("vehicle_id"), unused -> new ArrayList<>())
                                .add(new OpsPoint(
                                        rs.getTimestamp("recorded_at").toInstant(),
                                        rs.getString("event_key"),
                                        rs.getDouble("speed"),
                                        rs.getBoolean("acc_on"),
                                        rs.getBoolean("ac_on"),
                                        rs.getBigDecimal("consumed_kwh"),
                                        rs.getBigDecimal("charged_kwh")));
                    }
                    return grouped;
                });
        if (byVehicle == null || byVehicle.isEmpty()) return List.of();

        java.time.ZoneId bj = java.time.ZoneId.of("Asia/Shanghai");
        Comparator<OpsPoint> order =
                Comparator.comparing(OpsPoint::recordedAt).thenComparing(OpsPoint::eventKey);
        var rows = new ArrayList<DailyOpsRow>();
        for (var entry : byVehicle.entrySet()) {
            String vid = entry.getKey();
            var pts = entry.getValue();
            pts.sort(order);
            var byDay = new TreeMap<LocalDate, OpsAcc>();
            OpsPoint prev = null;
            boolean chargingOpen = false;
            for (var cur : pts) {
                LocalDate day = cur.recordedAt().atZone(bj).toLocalDate();
                var acc = byDay.computeIfAbsent(day, unused -> new OpsAcc());
                if (prev != null) {
                    long sec = ChronoUnit.SECONDS.between(prev.recordedAt(), cur.recordedAt());
                    double min = sec / 60.0;
                    if (sec > 0) {
                        if (prev.consumedKwh() != null && cur.consumedKwh() != null
                                && cur.consumedKwh().compareTo(prev.consumedKwh()) >= 0) {
                            acc.energyObserved = true;
                            acc.consumed = acc.consumed.add(cur.consumedKwh().subtract(prev.consumedKwh()));
                        }
                        if (prev.chargedKwh() != null && cur.chargedKwh() != null
                                && cur.chargedKwh().compareTo(prev.chargedKwh()) > 0) {
                            acc.charged = acc.charged.add(cur.chargedKwh().subtract(prev.chargedKwh()));
                            if (!chargingOpen || sec > 300) {
                                acc.chargeCount++;
                                chargingOpen = true;
                            }
                        } else {
                            chargingOpen = false;
                        }
                        if (min <= 5.0) {
                            if (prev.speed() > 0) acc.drivingMin += min;
                            else {
                                acc.parkingMin += min;
                                if (prev.accOn()) acc.idleMin += min;
                            }
                            if (prev.acOn()) acc.acMin += min;
                        }
                    }
                }
                prev = cur;
            }
            for (var d : byDay.entrySet()) {
                var a = d.getValue();
                rows.add(new DailyOpsRow(
                        vid, d.getKey(), a.consumed, a.charged, a.chargeCount,
                        a.drivingMin, a.parkingMin, a.idleMin, a.acMin, a.energyObserved));
            }
        }
        return rows;
    }

    private static Double nullableDouble(Object value) {
        return value instanceof Number n ? n.doubleValue() : null;
    }

    private static double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
        double dLat = Math.toRadians(lat2 - lat1) / 2.0;
        double dLon = Math.toRadians(lon2 - lon1) / 2.0;
        double a =
                Math.sin(dLat) * Math.sin(dLat)
                        + Math.cos(Math.toRadians(lat1))
                                * Math.cos(Math.toRadians(lat2))
                                * Math.sin(dLon)
                                * Math.sin(dLon);
        return 6371000.0 * 2.0 * Math.asin(Math.min(1.0, Math.sqrt(a)));
    }

    /** 按租户与授权车辆聚合区间速度分布、工况点位和SOC极值，不拉取原始遥测进内存。 */
    public Map<String, Object> speedAndEnergySummary(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return Map.of();
        var args =
                scope(tenant, dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        var rows =
                jdbc.queryForList(
                        """
                        SELECT COUNT(*) AS total_points,
                               SUM(CASE WHEN valid = true THEN 1 ELSE 0 END) AS gps_points,
                               SUM(CASE WHEN speed > 0 THEN 1 ELSE 0 END) AS moving_points,
                               SUM(CASE WHEN speed = 0 AND acc_on = true THEN 1 ELSE 0 END) AS idle_points,
                               SUM(CASE WHEN speed = 0 AND acc_on = false THEN 1 ELSE 0 END) AS parked_points,
                               AVG(speed) AS avg_speed,
                               AVG(CASE WHEN speed > 0 THEN speed ELSE NULL END) AS moving_avg_speed,
                               MAX(speed) AS max_speed,
                               AVG(soc) AS avg_soc,
                               MIN(soc) AS min_soc,
                               MAX(soc) AS max_soc,
                               SUM(CASE WHEN ac_on = true THEN 1 ELSE 0 END) AS ac_points,
                               SUM(CASE WHEN speed > 80 THEN 1 ELSE 0 END) AS overspeed_points,
                               SUM(CASE WHEN speed = 0 THEN 1 ELSE 0 END) AS bucket_zero,
                               SUM(CASE WHEN speed > 0 AND speed <= 30 THEN 1 ELSE 0 END) AS bucket_low,
                               SUM(CASE WHEN speed > 30 AND speed <= 60 THEN 1 ELSE 0 END) AS bucket_mid,
                               SUM(CASE WHEN speed > 60 AND speed <= 80 THEN 1 ELSE 0 END) AS bucket_high,
                               SUM(CASE WHEN speed > 80 THEN 1 ELSE 0 END) AS bucket_overspeed
                        FROM gb2_telemetry
                        WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id IN(:vehicles)
                          AND recorded_at>=:from AND recorded_at<:to AND drift=false
                        """,
                        args);
        return rows.isEmpty() ? Map.of() : rows.getFirst();
    }

    /** 按自然日聚合区间速度均值与峰值，供图文报告速度趋势图使用。 */
    public List<Map<String, Object>> dailySpeedTrend(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                scope(tenant, dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        return jdbc.queryForList(
                """
                SELECT DATE(recorded_at) AS business_date,
                       COUNT(*) AS points,
                       ROUND(AVG(speed), 2) AS avg_speed,
                       ROUND(MAX(speed), 2) AS max_speed
                FROM gb2_telemetry
                WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id IN(:vehicles)
                  AND recorded_at>=:from AND recorded_at<:to AND drift=false
                GROUP BY DATE(recorded_at)
                ORDER BY business_date
                """,
                args);
    }

    /** 按UTC小时聚合遥测点数与车速，服务层再统一转换为北京时间0-23时以兼容H2与MySQL。 */
    public List<Map<String, Object>> hourlyTelemetrySummary(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                scope(tenant, dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        return jdbc.queryForList(
                """
                SELECT HOUR(recorded_at) AS utc_hour,
                       COUNT(*) AS points,
                       SUM(CASE WHEN speed > 0 THEN 1 ELSE 0 END) AS moving_points,
                       ROUND(AVG(speed), 2) AS avg_speed,
                       ROUND(MAX(speed), 2) AS max_speed
                FROM gb2_telemetry
                WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id IN(:vehicles)
                  AND recorded_at>=:from AND recorded_at<:to AND drift=false
                GROUP BY HOUR(recorded_at)
                ORDER BY utc_hour
                """,
                args);
    }

    /** 按车辆汇总遥测活跃度、速度极值、SOC及超速占比，供单车健康排行使用。 */
    public List<Map<String, Object>> vehicleTelemetrySummary(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                scope(tenant, dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        return jdbc.queryForList(
                """
                SELECT vehicle_id AS vehicleId,
                       COUNT(*) AS points,
                       SUM(CASE WHEN speed > 0 THEN 1 ELSE 0 END) AS moving_points,
                       SUM(CASE WHEN speed > 80 THEN 1 ELSE 0 END) AS overspeed_points,
                       ROUND(AVG(CASE WHEN speed > 0 THEN speed ELSE NULL END), 2) AS moving_avg_speed,
                       ROUND(MAX(speed), 2) AS max_speed,
                       ROUND(AVG(soc), 2) AS avg_soc
                FROM gb2_telemetry
                WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id IN(:vehicles)
                  AND recorded_at>=:from AND recorded_at<:to AND drift=false
                GROUP BY vehicle_id
                """,
                args);
    }

    /** 概览只看日汇总：按北京自然日算每车仪表里程增量再求和，不加载原始定位点。 */
    public List<Map<String, Object>> dailyMileage(
            String tenant, Long dept, String vehicle, Instant from, Instant to) {
        return jdbc.queryForList(
                "SELECT d AS `day`, SUM(delta) AS km FROM ("
                    + " SELECT vehicle_id,DATE(recorded_at) AS d,MAX(mileage)-MIN(mileage) AS delta,"
                    + " COUNT(*) AS n FROM gb2_telemetry WHERE tenant_id=:tenant AND dept_id=:dept"
                    + " AND (:vehicle='' OR vehicle_id=:vehicle) AND recorded_at>=:from"
                    + " AND recorded_at<:to AND mileage IS NOT NULL AND drift=false"
                    + " GROUP BY vehicle_id,d) t"
                    + " WHERE n>=2 AND delta>0 GROUP BY d ORDER BY d",
                scope(tenant, dept)
                        .addValue("vehicle", vehicle)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to)));
    }

    /** 每车最新位置从快照点查，避免扫描历史定位表；最新位置只由接入事务维护。 */
    public List<Map<String, Object>> latest(String tenant, Long dept, int limit) {
        return jdbc.queryForList(
                "SELECT s.*,v.plate_no,v.energy_type FROM gb2_vehicle_location_snapshot s"
                    + " JOIN gb2_vehicle v ON v.tenant_id=s.tenant_id AND v.dept_id=s.dept_id"
                    + " AND v.id=s.vehicle_id WHERE s.tenant_id=:tenant AND s.dept_id=:dept"
                    + " ORDER BY s.vehicle_id LIMIT :limit",
                scope(tenant, dept).addValue("limit", limit));
    }

    /** 历史最新位置仅用于对账和故障兜底，不参与正常监控读取。 */
    public List<Map<String, Object>> latestFromHistory(String tenant, Long dept, int limit) {
        return jdbc.queryForList(
                "SELECT t.*,v.plate_no,v.energy_type FROM gb2_telemetry t JOIN gb2_vehicle v ON"
                    + " v.tenant_id=t.tenant_id AND v.dept_id=t.dept_id AND v.id=t.vehicle_id WHERE"
                    + " t.tenant_id=:tenant AND t.dept_id=:dept AND t.valid=true AND t.drift=false"
                    + " AND NOT EXISTS(SELECT 1 FROM gb2_telemetry newer WHERE"
                    + " newer.tenant_id=t.tenant_id AND newer.dept_id=t.dept_id AND"
                    + " newer.vehicle_id=t.vehicle_id AND newer.valid=true AND newer.drift=false"
                    + " AND (newer.recorded_at>t.recorded_at OR (newer.recorded_at=t.recorded_at"
                    + " AND newer.event_key>t.event_key))) ORDER BY t.vehicle_id LIMIT :limit",
                scope(tenant, dept).addValue("limit", limit));
    }

    /** 今日和昨日上线按有效定位去重计车，只统计当前查询可见的车辆集合。 */
    public Map<String, Long> onlineDays(String tenant, Long dept, List<String> vehicles) {
        if (vehicles.isEmpty()) return Map.of("todayOnline", 0L, "yesterdayOnline", 0L);
        var zone = java.time.ZoneId.of("Asia/Shanghai");
        var today = java.time.LocalDate.now(zone);
        var args =
                scope(tenant, dept)
                        .addValue("vehicles", vehicles)
                        .addValue(
                                "from",
                                Timestamp.from(today.minusDays(1).atStartOfDay(zone).toInstant()))
                        .addValue("today", Timestamp.from(today.atStartOfDay(zone).toInstant()))
                        .addValue(
                                "to",
                                Timestamp.from(today.plusDays(1).atStartOfDay(zone).toInstant()));
        var rows =
                jdbc.queryForList(
                        "SELECT CASE WHEN recorded_at>=:today THEN 'todayOnline' ELSE"
                            + " 'yesterdayOnline' END AS period_name,count(DISTINCT vehicle_id) AS"
                            + " total FROM gb2_telemetry WHERE tenant_id=:tenant AND dept_id=:dept"
                            + " AND vehicle_id IN(:vehicles) AND recorded_at>=:from AND"
                            + " recorded_at<:to AND valid=true AND drift=false GROUP BY CASE WHEN"
                            + " recorded_at>=:today THEN 'todayOnline' ELSE 'yesterdayOnline' END",
                        args);
        var result = new HashMap<String, Long>(Map.of("todayOnline", 0L, "yesterdayOnline", 0L));
        for (var row : rows)
            result.put(
                    String.valueOf(row.get("period_name")),
                    ((Number) row.get("total")).longValue());
        return result;
    }

    /** 统一生成范围参数，所有路径均保留租户及组织条件。 */
    private MapSqlParameterSource scope(String tenant, Long dept) {
        return new MapSqlParameterSource("tenant", tenant).addValue("dept", dept);
    }

    /** 保留可空计数器，未知值不能转换成0后制造能耗差。 */
    private TelemetrySample sample(ResultSet result, int index) throws SQLException {
        Map<String, Object> signals;
        try {
            signals =
                    json.readValue(
                            result.getString("signals_json"),
                            new com.fasterxml.jackson.core.type.TypeReference<>() {});
        } catch (com.fasterxml.jackson.core.JsonProcessingException error) {
            throw new SQLException("遥测信号结构损坏", error);
        }
        return new TelemetrySample(
                result.getString("event_key"),
                result.getString("vehicle_id"),
                result.getTimestamp("recorded_at").toInstant(),
                result.getDouble("longitude"),
                result.getDouble("latitude"),
                result.getDouble("speed"),
                (Double) result.getObject("soc"),
                result.getBigDecimal("mileage"),
                result.getBigDecimal("consumed_kwh"),
                result.getBigDecimal("charged_kwh"),
                result.getBoolean("acc_on"),
                result.getBoolean("ac_on"),
                (Double) result.getObject("set_temperature"),
                (Double) result.getObject("cabin_temperature"),
                result.getBoolean("valid"),
                result.getBoolean("drift"),
                result.getString("source"),
                signals);
    }
}
