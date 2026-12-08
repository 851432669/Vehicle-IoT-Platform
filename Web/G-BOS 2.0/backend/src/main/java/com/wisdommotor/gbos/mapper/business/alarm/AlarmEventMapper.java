package com.wisdommotor.gbos.mapper.business.alarm;

import com.wisdommotor.gbos.domain.business.alarm.bo.AlarmEventBo;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;

import javax.sql.DataSource;

/** 报警事实扩展SQL，基础处置仍复用原报警聚合及审计表。 */
@Repository
public class AlarmEventMapper {
    private final NamedParameterJdbcTemplate jdbc;

    /** 复用同一事务数据源。 */
    public AlarmEventMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    /** 同一车辆的来源事件只创建一次。 */
    public String eventId(String tenant, Long dept, String vehicle, String event) {
        var rows =
                jdbc.queryForList(
                        "SELECT id FROM gb2_alarm_detail WHERE tenant_id=:tenant AND dept_id=:dept"
                                + " AND vehicle_id=:vehicle AND event_key=:event",
                        new MapSqlParameterSource("tenant", tenant)
                                .addValue("dept", dept)
                                .addValue("vehicle", vehicle)
                                .addValue("event", event),
                        String.class);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 基础事件与扩展字段同事务创建，处置初始状态固定未处理。 */
    public void insert(String tenant, Long dept, String id, AlarmEventBo input) {
        var args =
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("id", id)
                        .addValue("vehicle", input.vehicleId())
                        .addValue("from", Timestamp.from(input.startedAt()))
                        .addValue(
                                "to",
                                input.endedAt() == null ? null : Timestamp.from(input.endedAt()))
                        .addValue("state", input.endedAt() == null ? "ACTIVE" : "RECOVERED")
                        .addValue("event", input.eventKey())
                        .addValue("type", input.type())
                        .addValue("level", input.level())
                        .addValue("speed", input.speed())
                        .addValue("description", input.description())
                        .addValue("source", input.source())
                        .addValue("risk", input.risk())
                        .addValue("fault", input.faultCode());
        jdbc.update(
                "INSERT INTO"
                    + " gb2_alarm(id,tenant_id,dept_id,vehicle_id,event_state,handle_state,version,started_at,ended_at)"
                    + " VALUES(:id,:tenant,:dept,:vehicle,:state,'UNPROCESSED',0,:from,:to)",
                args);
        jdbc.update(
                "INSERT INTO"
                    + " gb2_alarm_detail(id,tenant_id,dept_id,vehicle_id,event_key,event_type,event_level,speed,description,source,risk,fault_code)"
                    + " VALUES(:id,:tenant,:dept,:vehicle,:event,:type,:level,:speed,:description,:source,:risk,:fault)",
                args);
    }

    /** 恢复只补结束时间与事件状态，不覆盖人工处理结果。 */
    public void recover(String tenant, Long dept, String id, Instant end) {
        jdbc.update(
                "UPDATE gb2_alarm SET event_state='RECOVERED',ended_at=:end,version=version+1 WHERE"
                        + " tenant_id=:tenant AND dept_id=:dept AND id=:id AND ended_at IS NULL AND"
                        + " started_at<=:end",
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("id", id)
                        .addValue("end", Timestamp.from(end)));
    }

    /** 完整列表读取同组织车辆显示名，半开时间范围不重复计入日边界。 */
    public List<Map<String, Object>> query(
            String tenant,
            Long dept,
            Map<String, String> filters,
            Instant from,
            Instant to,
            int limit,
            long offset) {
        var args =
                args(tenant, dept, filters, from, to)
                        .addValue("limit", limit)
                        .addValue("offset", offset);
        return jdbc.queryForList(
                eventColumns()
                        + where()
                        + " ORDER BY a.started_at DESC,a.id LIMIT :limit OFFSET :offset",
                args);
    }

    /** 直接定位归属当前租户和组织的报警，避免按日期分页猜测事件。 */
    public Map<String, Object> detail(String tenant, Long dept, String id) {
        return jdbc.queryForList(
                        eventColumns() + " WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.id=:id",
                        new MapSqlParameterSource("tenant", tenant).addValue("dept", dept).addValue("id", id))
                .stream().findFirst().orElse(null);
    }

    private String eventColumns() {
        return "SELECT"
                    + " a.*,d.event_type,d.event_level,d.speed,d.description,d.source,d.risk,d.fault_code,v.plate_no,v.energy_type"
                    + " FROM gb2_alarm a LEFT JOIN gb2_alarm_detail d ON d.id=a.id AND"
                    + " d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id LEFT JOIN gb2_vehicle v ON"
                    + " v.id=a.vehicle_id AND v.tenant_id=a.tenant_id AND v.dept_id=a.dept_id";
    }

    /** 总数与数据共用条件，缺扩展资料的历史报警仍可查询。 */
    public long count(
            String tenant, Long dept, Map<String, String> filters, Instant from, Instant to) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM gb2_alarm a LEFT JOIN gb2_alarm_detail d ON d.id=a.id AND"
                        + " d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id"
                        + where(),
                args(tenant, dept, filters, from, to),
                Long.class);
    }

    /** 类型和等级分布直接在数据库按完整筛选聚合，不能只统计浏览器当前页。 */
    public List<Map<String, Object>> distribution(
            String tenant, Long dept, Map<String, String> filters, Instant from, Instant to) {
        return jdbc.queryForList(
                "SELECT d.event_type,d.event_level,count(*) AS event_count FROM gb2_alarm a LEFT"
                        + " JOIN gb2_alarm_detail d ON d.id=a.id AND d.tenant_id=a.tenant_id AND"
                        + " d.dept_id=a.dept_id"
                        + where()
                        + " GROUP BY d.event_type,d.event_level",
                args(tenant, dept, filters, from, to));
    }

    /** 筛选语义集中定义，不能把五种处置状态压成两种。 */
    /** 按车辆和原始故障码汇总重复事件，使用与报警页相同的权限及筛选条件。 */
    public List<Map<String, Object>> repeatedFaults(String tenant, Long dept, Map<String, String> filters,
                                                     Instant from, Instant to) {
        return jdbc.queryForList(
                "SELECT a.vehicle_id,v.plate_no,d.fault_code,count(*) AS occurrences,MAX(a.started_at) AS latest_at"
                        + " FROM gb2_alarm a JOIN gb2_alarm_detail d ON d.id=a.id AND"
                        + " d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id LEFT JOIN gb2_vehicle v ON"
                        + " v.id=a.vehicle_id AND v.tenant_id=a.tenant_id AND v.dept_id=a.dept_id"
                        + where()
                        + " AND d.fault_code IS NOT NULL AND d.fault_code<>''"
                        + " GROUP BY a.vehicle_id,v.plate_no,d.fault_code HAVING COUNT(*)>=2"
                        + " ORDER BY occurrences DESC,latest_at DESC,a.vehicle_id,d.fault_code LIMIT 10",
                args(tenant, dept, filters, from, to));
    }

    private String where() {
        return " WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.started_at>=:from AND"
                + " a.started_at<:to AND (:vehicle='' OR a.vehicle_id=:vehicle) AND (:type='' OR"
                + " d.event_type=:type) AND (:level='' OR d.event_level=CAST(:level AS SIGNED))"
                + " AND (:handle='' OR a.handle_state=:handle) AND (:source='' OR"
                + " d.source=:source) AND (:method='' OR a.handling_method=:method) AND"
                + " TIMESTAMPDIFF(SECOND,a.started_at,COALESCE(a.ended_at,:now))>=:minSeconds"
                + " AND (:faultCode='' OR d.fault_code IN (:faultCodes))"
                + " AND (:faultOnly=false OR (d.fault_code IS NOT NULL AND d.fault_code<>''))";
    }

    /** 转换中文筛选字典，未知状态由服务层拒绝。 */
    private MapSqlParameterSource args(
            String tenant, Long dept, Map<String, String> filters, Instant from, Instant to) {
        String handle = filters.getOrDefault("处理状态", "");
        handle =
                switch (handle) {
                    case "未处理" -> "UNPROCESSED";
                    case "处理中" -> "PROCESSING";
                    case "已处理" -> "HANDLED";
                    case "已忽略" -> "IGNORED";
                    case "误报" -> "FALSE_POSITIVE";
                    default -> handle;
                };
        String method =
                switch (filters.getOrDefault("处理方式", "")) {
                    case "人工处理" -> "MANUAL";
                    case "自动处理" -> "AUTOMATIC";
                    default -> filters.getOrDefault("处理方式", "");
                };
        String duration = filters.getOrDefault("持续时长 >=", "");
        double seconds = duration.isBlank() ? 0 : Double.parseDouble(duration);
        if (seconds < 0)
            throw new com.wisdommotor.gbos.domain.business.support.BusinessFault("QUERY_INVALID", "持续时长不能为负数");
        String level = filters.getOrDefault("报警等级", filters.getOrDefault("故障等级", ""));
        level =
                switch (level) {
                    case "零级" -> "0";
                    case "一级" -> "1";
                    case "二级" -> "2";
                    case "三级" -> "3";
                    default -> level;
                };
        String rawFaultCode = filters.getOrDefault("faultCode", "").trim();
        var faultVariants = com.wisdommotor.gbos.service.business.support.FaultCodeCatalog.variants(rawFaultCode);
        return new MapSqlParameterSource("tenant", tenant)
                .addValue("dept", dept)
                .addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to))
                .addValue("vehicle", filters.getOrDefault("vehicleId", ""))
                .addValue("type", filters.getOrDefault("报警类型", filters.getOrDefault("故障类型", "")))
                .addValue("method", method)
                .addValue("now", Timestamp.from(Instant.now()))
                .addValue("minSeconds", seconds)
                .addValue("handle", handle)
                .addValue("level", level)
                .addValue("source", filters.getOrDefault("报警来源", ""))
                .addValue("faultCode", rawFaultCode)
                .addValue("faultCodes", faultVariants.isEmpty() ? List.of("") : faultVariants)
                .addValue("faultOnly", filters.getOrDefault("faultOnly", "false").equals("true"));
    }
    /** 汇总授权车辆区间内的故障码频次排行与累计持续时长。 */
    public List<Map<String, Object>> faultCodeSummary(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to, int limit) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to))
                        .addValue("now", Timestamp.from(Instant.now()))
                        .addValue("limit", limit);
        return jdbc.queryForList(
                """
                SELECT d.fault_code AS faultCode,
                       MAX(d.event_type) AS eventType,
                       MAX(d.description) AS description,
                       MAX(d.event_level) AS eventLevel,
                       COUNT(*) AS occurrences,
                       COUNT(DISTINCT a.vehicle_id) AS vehicleCount,
                       SUM(CASE WHEN a.handle_state='UNPROCESSED' THEN 1 ELSE 0 END) AS unprocessedCount,
                       COALESCE(SUM(TIMESTAMPDIFF(SECOND, a.started_at, COALESCE(a.ended_at, :now))), 0) AS durationSeconds
                FROM gb2_alarm a
                JOIN gb2_alarm_detail d ON d.id=a.id AND d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id
                WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.vehicle_id IN (:vehicles)
                  AND a.started_at>=:from AND a.started_at<:to
                  AND d.fault_code IS NOT NULL AND d.fault_code<>''
                GROUP BY d.fault_code
                ORDER BY occurrences DESC, durationSeconds DESC
                LIMIT :limit
                """,
                args);
    }

    /** 汇总授权车辆区间内的报警总数、等级构成和类型分布。 */
    public Map<String, Object> alarmOverview(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return Map.of();
        var args =
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        var rows =
                jdbc.queryForList(
                        """
                        SELECT COUNT(*) AS totalAlarms,
                               SUM(CASE WHEN d.fault_code IS NOT NULL AND d.fault_code<>'' THEN 1 ELSE 0 END) AS totalFaults,
                               SUM(CASE WHEN a.handle_state='UNPROCESSED' THEN 1 ELSE 0 END) AS unprocessedAlarms,
                               SUM(CASE WHEN d.event_level=3 THEN 1 ELSE 0 END) AS level3,
                               SUM(CASE WHEN d.event_level=2 THEN 1 ELSE 0 END) AS level2,
                               SUM(CASE WHEN d.event_level=1 THEN 1 ELSE 0 END) AS level1,
                               SUM(CASE WHEN COALESCE(d.event_level,0)=0 THEN 1 ELSE 0 END) AS level0
                        FROM gb2_alarm a
                        LEFT JOIN gb2_alarm_detail d ON d.id=a.id AND d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id
                        WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.vehicle_id IN (:vehicles)
                          AND a.started_at>=:from AND a.started_at<:to
                        """,
                        args);
        return rows.isEmpty() ? Map.of() : rows.getFirst();
    }

    /** 按报警类型统计授权车辆区间分布，按频次降序返回。 */
    public List<Map<String, Object>> alarmTypeBreakdown(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to, int limit) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to))
                        .addValue("limit", limit);
        return jdbc.queryForList(
                """
                SELECT COALESCE(NULLIF(d.event_type,''), '未分类事件') AS eventType,
                       COUNT(*) AS count
                FROM gb2_alarm a
                LEFT JOIN gb2_alarm_detail d ON d.id=a.id AND d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id
                WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.vehicle_id IN (:vehicles)
                  AND a.started_at>=:from AND a.started_at<:to
                GROUP BY COALESCE(NULLIF(d.event_type,''), '未分类事件')
                ORDER BY count DESC
                LIMIT :limit
                """,
                args);
    }

    /** 按UTC小时聚合报警与故障发生分布，供服务层换算北京时间24小时风险曲线。 */
    public List<Map<String, Object>> hourlyAlarmSummary(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        return jdbc.queryForList(
                """
                SELECT HOUR(a.started_at) AS utc_hour,
                       COUNT(*) AS alarmCount,
                       SUM(CASE WHEN d.fault_code IS NOT NULL AND d.fault_code<>'' THEN 1 ELSE 0 END) AS faultCount
                FROM gb2_alarm a
                LEFT JOIN gb2_alarm_detail d ON d.id=a.id AND d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id
                WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.vehicle_id IN (:vehicles)
                  AND a.started_at>=:from AND a.started_at<:to
                GROUP BY HOUR(a.started_at)
                ORDER BY utc_hour
                """,
                args);
    }

    /** 按车辆聚合报警/故障等级与未处理积压，用于计算单车健康评分。 */
    public List<Map<String, Object>> vehicleAlarmSummary(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        return jdbc.queryForList(
                """
                SELECT a.vehicle_id AS vehicleId,
                       COUNT(*) AS totalAlarms,
                       SUM(CASE WHEN d.fault_code IS NOT NULL AND d.fault_code<>'' THEN 1 ELSE 0 END) AS totalFaults,
                       SUM(CASE WHEN a.handle_state='UNPROCESSED' THEN 1 ELSE 0 END) AS unprocessedAlarms,
                       SUM(CASE WHEN d.event_level=3 THEN 1 ELSE 0 END) AS level3,
                       SUM(CASE WHEN d.event_level=2 THEN 1 ELSE 0 END) AS level2,
                       SUM(CASE WHEN d.event_level=1 THEN 1 ELSE 0 END) AS level1
                FROM gb2_alarm a
                LEFT JOIN gb2_alarm_detail d ON d.id=a.id AND d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id
                WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.vehicle_id IN (:vehicles)
                  AND a.started_at>=:from AND a.started_at<:to
                GROUP BY a.vehicle_id
                """,
                args);
    }

    /** 按自然日聚合报警与故障发生趋势，支撑风险趋势研判。 */
    public List<Map<String, Object>> dailyAlarmTrend(
            String tenant, Long dept, List<String> vehicles, Instant from, Instant to) {
        if (vehicles.isEmpty()) return List.of();
        var args =
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("vehicles", vehicles)
                        .addValue("from", Timestamp.from(from))
                        .addValue("to", Timestamp.from(to));
        return jdbc.queryForList(
                """
                SELECT DATE(a.started_at) AS business_date,
                       COUNT(*) AS alarms,
                       SUM(CASE WHEN d.fault_code IS NOT NULL AND d.fault_code<>'' THEN 1 ELSE 0 END) AS faults
                FROM gb2_alarm a
                LEFT JOIN gb2_alarm_detail d ON d.id=a.id AND d.tenant_id=a.tenant_id AND d.dept_id=a.dept_id
                WHERE a.tenant_id=:tenant AND a.dept_id=:dept AND a.vehicle_id IN (:vehicles)
                  AND a.started_at>=:from AND a.started_at<:to
                GROUP BY DATE(a.started_at)
                ORDER BY business_date
                """,
                args);
    }
}
