package com.wisdommotor.gbos.mapper.business.telemetry;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

import javax.sql.DataSource;

/** 整车信号事实SQL，查询直接按系统和时间索引分页，不扫描全部GPS历史。 */
@Repository
public class SignalMapper {
    private static final String SAMPLE_SECOND =
            "TIMESTAMPADD(MICROSECOND,-EXTRACT(MICROSECOND FROM f.recorded_at),f.recorded_at)";
    private final NamedParameterJdbcTemplate jdbc;

    /** 使用应用事务数据源。 */
    public SignalMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    /** 同一来源事件、车辆和子系统只写一次。 */
    public boolean exists(String tenant, Long dept, String vehicle, String event, String system) {
        return jdbc.queryForObject(
                        "SELECT count(*) FROM gb2_signal_fact WHERE tenant_id=:tenant AND"
                                + " dept_id=:dept AND vehicle_id=:vehicle AND event_key=:event AND"
                                + " system_name=:system",
                        scope(tenant, dept)
                                .addValue("vehicle", vehicle)
                                .addValue("event", event)
                                .addValue("system", system),
                        Long.class)
                > 0;
    }

    /** 保存解码后的物理量与来源，历史不依赖之后修改的协议规则。 */
    public void insert(
            String tenant,
            Long dept,
            String vehicle,
            String event,
            String system,
            Instant at,
            String source,
            String values) {
        jdbc.update(
                "INSERT INTO"
                    + " gb2_signal_fact(tenant_id,dept_id,vehicle_id,event_key,system_name,recorded_at,source,values_json)"
                    + " VALUES(:tenant,:dept,:vehicle,:event,:system,:at,:source,:values)",
                scope(tenant, dept)
                        .addValue("vehicle", vehicle)
                        .addValue("event", event)
                        .addValue("system", system)
                        .addValue("at", Timestamp.from(at))
                        .addValue("source", source)
                        .addValue("values", values));
    }

    /** 只读取已注册协议对应CAN标识的解析规则。 */
    public List<String> rules(String tenant, Long dept, String prefix) {
        return jdbc.queryForList(
                "SELECT values_json FROM gb2_protocol_registry WHERE tenant_id=:tenant AND"
                    + " dept_id=:dept AND kind='resolution' AND natural_key LIKE :prefix ORDER BY"
                    + " id",
                scope(tenant, dept).addValue("prefix", prefix + ":%"),
                String.class);
    }

    /** 查询单个整车系统，输出可见基础资料与信号快照。 */
    public List<Map<String, Object>> query(
            String tenant,
            Long dept,
            String system,
            String vehicle,
            Instant from,
            Instant to,
            int limit,
            long offset) {
        return jdbc.queryForList(
                "WITH samples AS (SELECT DISTINCT f.vehicle_id," + SAMPLE_SECOND + " AS sampled_at"
                    + " FROM gb2_signal_fact f" + where()
                    + " ORDER BY sampled_at DESC,f.vehicle_id LIMIT :limit OFFSET :offset)"
                    + " SELECT f.vehicle_id,f.recorded_at,f.source,f.values_json,v.plate_no,"
                    + " JSON_UNQUOTE(JSON_EXTRACT(p.values_json,'$.\"生产序号\"')) AS serial_no"
                    + " FROM samples s JOIN gb2_signal_fact f ON f.vehicle_id=s.vehicle_id"
                    + " AND f.recorded_at>=s.sampled_at AND f.recorded_at<TIMESTAMPADD(SECOND,1,s.sampled_at)"
                    + " JOIN gb2_vehicle v ON v.id=f.vehicle_id"
                    + " AND v.tenant_id=f.tenant_id AND v.dept_id=f.dept_id LEFT JOIN"
                    + " gb2_vehicle_profile p ON p.id=v.id AND p.tenant_id=v.tenant_id AND"
                    + " p.dept_id=v.dept_id"
                        + where()
                        + " ORDER BY s.sampled_at DESC,s.vehicle_id,f.recorded_at,f.event_key",
                args(tenant, dept, system, vehicle, from, to)
                        .addValue("limit", limit)
                        .addValue("offset", offset));
    }

    /** 列表总数保持同一范围和时间语义。 */
    public long count(
            String tenant, Long dept, String system, String vehicle, Instant from, Instant to) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM (SELECT DISTINCT f.vehicle_id," + SAMPLE_SECOND
                        + " AS sampled_at FROM gb2_signal_fact f" + where() + ") samples",
                args(tenant, dept, system, vehicle, from, to),
                Long.class);
    }

    /** 固定筛选条件不接受客户端SQL字段。 */
    private String where() {
        return " WHERE f.tenant_id=:tenant AND f.dept_id=:dept AND f.system_name=:system AND"
                + " (:vehicle='' OR f.vehicle_id=:vehicle) AND f.recorded_at>=:from AND"
                + " f.recorded_at<:to";
    }

    /** 可信范围参数。 */
    private MapSqlParameterSource scope(String tenant, Long dept) {
        return new MapSqlParameterSource("tenant", tenant).addValue("dept", dept);
    }

    /** 公共半开时间区间参数。 */
    private MapSqlParameterSource args(
            String tenant, Long dept, String system, String vehicle, Instant from, Instant to) {
        return scope(tenant, dept)
                .addValue("system", system)
                .addValue("vehicle", vehicle)
                .addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to));
    }
}
