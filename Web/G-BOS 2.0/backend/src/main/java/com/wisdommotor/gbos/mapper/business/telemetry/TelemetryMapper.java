package com.wisdommotor.gbos.mapper.business.telemetry;

import com.wisdommotor.gbos.domain.business.telemetry.TelemetrySample;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.*;
import java.time.Instant;
import java.util.*;

import javax.sql.DataSource;

/** 遥测SQL只负责受范围约束的事实持久化与区间读取，不计算驾驶评分或能耗。 */
@Repository
public class TelemetryMapper {
    private final NamedParameterJdbcTemplate jdbc;
    private final com.fasterxml.jackson.databind.ObjectMapper json;

    /** 使用共享数据源和序列化器，避免Mapper依赖Service。 */
    public TelemetryMapper(
            DataSource dataSource, com.fasterxml.jackson.databind.ObjectMapper json) {
        this.jdbc = new NamedParameterJdbcTemplate(dataSource);
        this.json = json;
    }

    /** 同一车辆/事件键只持久化一次；重复传输交给唯一键判定。 */
    public void insert(String tenant, Long dept, TelemetrySampleBo value, String signals) {
        var args =
                scope(tenant, dept)
                        .addValue("vehicle", value.vehicleId())
                        .addValue("event", value.eventKey())
                        .addValue("at", Timestamp.from(value.recordedAt()))
                        .addValue("lon", value.longitude())
                        .addValue("lat", value.latitude())
                        .addValue("speed", value.speed())
                        .addValue("soc", value.soc())
                        .addValue("mileage", value.mileage())
                        .addValue("consumed", value.consumedKwh())
                        .addValue("charged", value.chargedKwh())
                        .addValue("acc", value.accOn())
                        .addValue("ac", value.acOn())
                        .addValue("setTemp", value.setTemperature())
                        .addValue("cabinTemp", value.cabinTemperature())
                        .addValue("valid", value.valid())
                        .addValue("drift", value.drift())
                        .addValue("source", value.source())
                        .addValue("signals", signals);
        jdbc.update(
                "INSERT INTO"
                    + " gb2_telemetry(tenant_id,dept_id,vehicle_id,event_key,recorded_at,longitude,latitude,speed,soc,mileage,consumed_kwh,charged_kwh,acc_on,ac_on,set_temperature,cabin_temperature,valid,drift,source,signals_json)"
                    + " VALUES(:tenant,:dept,:vehicle,:event,:at,:lon,:lat,:speed,:soc,:mileage,:consumed,:charged,:acc,:ac,:setTemp,:cabinTemp,:valid,:drift,:source,:signals)",
                args);
    }

    /** 通过唯一业务键检查重传；资产行锁保证同一车辆内串行化幂等判断。 */
    public boolean exists(String tenant, Long dept, String vehicle, String event) {
        return jdbc.queryForObject(
                        "SELECT count(*) FROM gb2_telemetry WHERE tenant_id=:tenant AND"
                                + " dept_id=:dept AND vehicle_id=:vehicle AND event_key=:event",
                        scope(tenant, dept).addValue("vehicle", vehicle).addValue("event", event),
                        Long.class)
                > 0;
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

    /** 每辆车最新事实一次查询，避免车辆树逐车查询。 */
    public List<Map<String, Object>> latest(String tenant, Long dept, int limit) {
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
