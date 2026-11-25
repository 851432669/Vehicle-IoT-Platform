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
    public record Fact(String vehicle, String event, String system, Instant at, String source, String values) {}
    private static final String INSERT_FACT = "INSERT INTO"
            + " gb2_signal_fact(tenant_id,dept_id,vehicle_id,event_key,system_name,recorded_at,source,values_json)"
            + " VALUES(:tenant,:dept,:vehicle,:event,:system,:at,:source,:values)";
    private static final String INSERT_FACT_IDEMPOTENT = INSERT_FACT
            + " ON DUPLICATE KEY UPDATE system_name=system_name";
    private static final String SAMPLE_SECOND =
            "TIMESTAMPADD(MICROSECOND,-EXTRACT(MICROSECOND FROM f.recorded_at),f.recorded_at)";
    private final NamedParameterJdbcTemplate jdbc;

    /** 使用应用事务数据源。 */
    public SignalMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    public void insert(String tenant, Long dept, List<Fact> facts) {
        insertWith(INSERT_FACT, tenant, dept, facts);
    }

    /** 事实唯一键为租户、车辆、事件与子系统；重复事件保留首次解码快照，不预查历史。 */
    public void insertIdempotent(String tenant, Long dept, List<Fact> facts) {
        insertWith(INSERT_FACT_IDEMPOTENT, tenant, dept, facts);
    }

    private void insertWith(String sql, String tenant, Long dept, List<Fact> facts) {
        if (facts.isEmpty()) return;
        jdbc.batchUpdate(sql,
                facts.stream().map(fact -> factArgs(tenant, dept, fact)).toArray(SqlParameterSource[]::new));
    }

    private MapSqlParameterSource factArgs(String tenant, Long dept, Fact fact) {
        return scope(tenant, dept).addValue("vehicle", fact.vehicle()).addValue("event", fact.event())
                .addValue("system", fact.system()).addValue("at", Timestamp.from(fact.at()))
                .addValue("source", fact.source()).addValue("values", fact.values());
    }

    public boolean exists(String tenant, Long dept, Fact fact) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM gb2_signal_fact WHERE"
                        + " tenant_id=:tenant AND dept_id=:dept AND vehicle_id=:vehicle"
                        + " AND event_key=:event AND system_name=:system)",
                scope(tenant, dept).addValue("vehicle", fact.vehicle()).addValue("event", fact.event())
                        .addValue("system", fact.system()), Boolean.class));
    }

    public Map<String, Map<String, Set<String>>> existingFacts(String tenant, Long dept,
                                                              Set<String> vehicles, Set<String> events) {
        var found = new HashMap<String, Map<String, Set<String>>>();
        jdbc.query("SELECT vehicle_id,event_key,system_name FROM gb2_signal_fact WHERE tenant_id=:tenant AND"
                + " dept_id=:dept AND vehicle_id IN (:vehicles) AND event_key IN (:events)",
                scope(tenant, dept).addValue("vehicles", vehicles).addValue("events", events), row -> {
                    found.computeIfAbsent(row.getString("vehicle_id"), key -> new HashMap<>())
                            .computeIfAbsent(row.getString("event_key").toLowerCase(Locale.ROOT), key -> new HashSet<>())
                            .add(row.getString("system_name"));
                });
        return found;
    }

    /** 每个协议版本一次读取，在事务内复用其 CAN 标识分组。 */
    public Map<String, List<String>> rules(String tenant, Long dept, String protocol) {
        var found = new HashMap<String, List<String>>();
        jdbc.query("SELECT natural_key,values_json FROM gb2_protocol_registry WHERE tenant_id=:tenant AND"
                + " dept_id=:dept AND kind='resolution' AND natural_key LIKE :prefix ORDER BY id",
                scope(tenant, dept).addValue("prefix", protocol + ":%"), row -> {
                    String[] parts = row.getString("natural_key").split(":", 4);
                    if (parts.length == 4) {
                        String key = parts[1] + ":" + parts[2];
                        found.computeIfAbsent(key, unused -> new ArrayList<>()).add(row.getString("values_json"));
                    }
                });
        return found;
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
