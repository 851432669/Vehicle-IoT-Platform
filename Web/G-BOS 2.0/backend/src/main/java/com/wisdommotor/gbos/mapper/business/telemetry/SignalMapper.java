package com.wisdommotor.gbos.mapper.business.telemetry;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.beans.factory.annotation.Value;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.SignalSampleWindow;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.Key;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.Bucket;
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
    @Value("${gbos.can-seconds.legacy-index-enabled:false}")
    private boolean legacyIndex;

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
        if (legacyIndex) jdbc.batchUpdate("""
                INSERT INTO gb2_signal_legacy_second(tenant_id,dept_id,system_name,sample_second,vehicle_id)
                    VALUES (:tenant,:dept,:system,FLOOR(UNIX_TIMESTAMP(:at)),:vehicle)
                ON DUPLICATE KEY UPDATE vehicle_id=VALUES(vehicle_id)
                """, facts.stream().map(fact -> factArgs(tenant, dept, fact)).toArray(SqlParameterSource[]::new));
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
        var keys = lastKeys(tenant, dept, system, vehicle, from, to, limit, offset);
        return readSamples(tenant, dept, system, from, to, keys);
    }

    /** 按已选定的车辆与采集秒批量取回完整信号，不扩大原查询时间范围。 */
    public List<Map<String, Object>> readSamples(
            String tenant, Long dept, String system, Instant from, Instant to, List<Key> keys) {
        var rows = new ArrayList<Map<String, Object>>();
        for (int offset = 0; offset < keys.size(); offset += 200) {
            rows.addAll(readSampleBatch(tenant, dept, system, from, to,
                    keys.subList(offset, Math.min(offset + 200, keys.size()))));
        }
        return rows;
    }

    private List<Map<String, Object>> readSampleBatch(
            String tenant, Long dept, String system, Instant from, Instant to, List<Key> keys) {
        var seconds = keys.stream().mapToLong(Key::second).summaryStatistics();
        Instant low = Instant.ofEpochSecond(seconds.getMin());
        Instant high = Instant.ofEpochSecond(seconds.getMax()).plusSeconds(1);
        var bounded = args(tenant, dept, system, "", from.isAfter(low) ? from : low,
                to.isBefore(high) ? to : high);
        var predicate = new StringJoiner(" OR ", "(", ")");
        for (int i = 0; i < keys.size(); i++) {
            var key = keys.get(i);
            Instant start = Instant.ofEpochSecond(key.second());
            predicate.add("(f.vehicle_id=:v" + i + " AND f.recorded_at>=:a" + i + " AND f.recorded_at<:b" + i + ")");
            bounded.addValue("v" + i, key.vehicle()).addValue("a" + i, Timestamp.from(start))
                    .addValue("b" + i, Timestamp.from(start.plusSeconds(1)));
        }
        return jdbc.queryForList("SELECT /*+ INDEX(f ix_signal_query) */ f.vehicle_id,f.event_key,"
                + "f.recorded_at,f.source,f.values_json,v.plate_no,"
                + " JSON_UNQUOTE(JSON_EXTRACT(p.values_json,'$.\"生产序号\"')) AS serial_no"
                + " FROM gb2_signal_fact f JOIN gb2_vehicle v ON v.id=f.vehicle_id"
                + " AND v.tenant_id=f.tenant_id AND v.dept_id=f.dept_id LEFT JOIN"
                + " gb2_vehicle_profile p ON p.id=v.id AND p.tenant_id=v.tenant_id AND p.dept_id=v.dept_id"
                + where() + " AND " + predicate + " ORDER BY " + SAMPLE_SECOND
                + " DESC,f.vehicle_id,f.recorded_at,f.event_key", bounded);
    }

    private List<Key> lastKeys(String tenant, Long dept, String system, String vehicle,
                               Instant from, Instant to, int limit, long offset) {
        if (legacyIndex) {
            return jdbc.query("SELECT f.vehicle_id,f.sample_second - FLOOR(UNIX_TIMESTAMP(:from)) FROM gb2_signal_legacy_second f"
                    + legacyWhere() + " ORDER BY f.sample_second DESC,f.vehicle_id LIMIT :limit OFFSET :offset",
                    legacyArgs(tenant, dept, system, vehicle, from, to).addValue("limit", limit).addValue("offset", offset),
                    (row, index) -> new Key(row.getString(1), system, from.getEpochSecond() + row.getLong(2)));
        }
        if (offset < 1_000) {
            int needed = Math.toIntExact(offset + limit);
            int max = Math.min(12_000, Math.max(1024, needed * 40));
            var params = args(tenant, dept, system, vehicle, from, to).addValue("scan", max);
            var rows = jdbc.query("SELECT /*+ INDEX(f ix_signal_query) */ f.vehicle_id,f.recorded_at FROM gb2_signal_fact f"
                    + " JOIN gb2_vehicle v ON v.id=f.vehicle_id AND v.tenant_id=f.tenant_id AND v.dept_id=f.dept_id"
                    + where() + " ORDER BY f.recorded_at DESC LIMIT :scan", params, (row, index) ->
                    new Key(row.getString(1), system, row.getTimestamp(2).toInstant().getEpochSecond()));
            if (rows.isEmpty()) return List.of();
            long oldest = rows.getLast().second();
            // 截断的那一秒重新取完整车辆集合，保证分页同秒顺序稳定。
            var keys = new HashSet<>(rows);
            if (rows.size() == max) {
                Instant start = Instant.ofEpochSecond(oldest);
                keys.addAll(sampleKeys(tenant, dept, system, vehicle, from.isAfter(start) ? from : start,
                        to.isBefore(start.plusSeconds(1)) ? to : start.plusSeconds(1)));
            }
            if (keys.size() >= needed || rows.size() < max) {
                return keys.stream().sorted(Comparator.comparingLong(Key::second).reversed().thenComparing(Key::vehicle))
                        .skip(offset).limit(limit).toList();
            }
        }
        return jdbc.query("SELECT /*+ INDEX(f ix_signal_query) */ DISTINCT f.vehicle_id," + SAMPLE_SECOND + " AS sampled_at"
                + " FROM gb2_signal_fact f JOIN gb2_vehicle v ON v.id=f.vehicle_id AND v.tenant_id=f.tenant_id AND v.dept_id=f.dept_id"
                + where() + " ORDER BY sampled_at DESC,f.vehicle_id LIMIT :limit OFFSET :offset",
                args(tenant, dept, system, vehicle, from, to).addValue("limit", limit).addValue("offset", offset),
                (row, index) -> new Key(row.getString(1), system, row.getTimestamp(2).toInstant().getEpochSecond()));
    }

    /** 列表总数保持同一范围和时间语义。 */
    public long count(
            String tenant, Long dept, String system, String vehicle, Instant from, Instant to) {
        if (legacyIndex) {
            return jdbc.queryForObject("SELECT COUNT(*) FROM gb2_signal_legacy_second f" + legacyWhere(),
                    legacyArgs(tenant, dept, system, vehicle, from, to), Long.class);
        }
        return jdbc.queryForObject(
                "SELECT count(*) FROM (SELECT /*+ INDEX(f ix_signal_query) */ DISTINCT f.vehicle_id," + SAMPLE_SECOND
                        + " AS sampled_at FROM gb2_signal_fact f" + where() + ") samples",
                args(tenant, dept, system, vehicle, from, to),
                Long.class);
    }

    /** 报表按所选车辆和时间切片读取旧明细的首尾采集秒。 */
    public List<Key> reportSampleCandidates(String tenant, Long dept, String system, List<String> vehicles,
                                      SignalSampleWindow sampling) {
        if (vehicles.isEmpty()) return List.of();
        QueryWindow window = sampling.window();
        boolean useIndex = legacyIndex && window.from().getNano() == 0 && window.to().getNano() == 0;
        String anchor = "FLOOR(UNIX_TIMESTAMP(:anchor))";
        String second = useIndex ? "(f.sample_second - " + anchor + ")"
                : "(FLOOR(UNIX_TIMESTAMP(f.recorded_at)) - " + anchor + ")";
        String value = useIndex ? second : "f.recorded_at";
        String table = useIndex ? "gb2_signal_legacy_second" : "gb2_signal_fact";
        String bounds = useIndex
                ? "f.sample_second>=" + anchor + " AND f.sample_second<" + anchor + "+:durationSeconds"
                : "f.recorded_at>=:from AND f.recorded_at<:to";
        var params = scope(tenant, dept).addValue("system", system).addValue("vehicles", vehicles)
                .addValue("from", Timestamp.from(window.from())).addValue("to", Timestamp.from(window.to()))
                .addValue("anchor", Timestamp.from(Instant.ofEpochSecond(sampling.fromSecond())))
                .addValue("durationSeconds", sampling.toSecond() - sampling.fromSecond())
                .addValue("bucketSeconds", sampling.bucketSeconds());
        return jdbc.query("SELECT f.vehicle_id,MIN(" + value + "),MAX(" + value + ") FROM " + table
                + " f JOIN gb2_vehicle v ON v.id=f.vehicle_id AND v.tenant_id=f.tenant_id AND v.dept_id=f.dept_id"
                + " WHERE f.tenant_id=:tenant AND f.dept_id=:dept AND f.system_name=:system"
                + " AND f.vehicle_id IN (:vehicles) AND " + bounds
                + " GROUP BY f.vehicle_id," + second + " - MOD(" + second + ",:bucketSeconds)",
                params, (row, index) -> {
                    long first = useIndex ? sampling.fromSecond() + row.getLong(2)
                            : row.getTimestamp(2).toInstant().getEpochSecond();
                    long last = useIndex ? sampling.fromSecond() + row.getLong(3)
                            : row.getTimestamp(3).toInstant().getEpochSecond();
                    String vehicle = row.getString(1);
                    return first == last ? List.of(new Key(vehicle, system, last))
                            : List.of(new Key(vehicle, system, first), new Key(vehicle, system, last));
                }).stream().flatMap(Collection::stream).toList();
    }

    /** 固定筛选条件不接受客户端SQL字段。 */
    public List<Key> sampleKeys(String tenant, Long dept, String system, String vehicle, Instant from, Instant to) {
        if (legacyIndex) {
            return jdbc.query("SELECT f.vehicle_id,f.sample_second - FLOOR(UNIX_TIMESTAMP(:from)) FROM gb2_signal_legacy_second f" + legacyWhere(),
                    legacyArgs(tenant, dept, system, vehicle, from, to),
                    (row, index) -> new Key(row.getString(1), system, from.getEpochSecond() + row.getLong(2)));
        }
        return jdbc.query("SELECT /*+ INDEX(f ix_signal_query) */ DISTINCT f.vehicle_id," + SAMPLE_SECOND + " AS sampled_at FROM gb2_signal_fact f"
                        + " JOIN gb2_vehicle v ON v.id=f.vehicle_id AND v.tenant_id=f.tenant_id AND v.dept_id=f.dept_id"
                        + where(), args(tenant, dept, system, vehicle, from, to), (row, index) ->
                new Key(row.getString(1), system, row.getTimestamp(2).toInstant().getEpochSecond()));
    }

    public List<Fact> legacyMinute(String tenant, long dept, String system, String vehicle, Instant from, boolean lock) {
        return jdbc.query("SELECT f.vehicle_id,f.event_key,f.system_name,f.recorded_at,f.source,f.values_json"
                + " FROM gb2_signal_fact f" + where() + " ORDER BY f.recorded_at,f.event_key" + (lock ? " FOR UPDATE" : ""),
                args(tenant, dept, system, vehicle, from, from.plusSeconds(60)),
                (row, number) -> new Fact(row.getString(1), row.getString(2), row.getString(3),
                        row.getTimestamp(4).toInstant(), row.getString(5), row.getString(6)));
    }

    public List<Bucket> dueLegacyMinutes(Instant cutoff, int limit) {
        // The migration consumes a bounded prefix of the existing seconds index on each pass.
        return jdbc.query("""
                SELECT tenant_id,dept_id,vehicle_id,system_name,
                       bucket_second - FLOOR(UNIX_TIMESTAMP(:cutoff)) AS minute_offset
                FROM (
                    SELECT r.tenant_id,r.dept_id,r.vehicle_id,r.system_name,
                           FLOOR(r.sample_second / 60.0)*60 AS bucket_second
                    FROM gb2_signal_legacy_second r
                    WHERE r.sample_second<FLOOR(UNIX_TIMESTAMP(:cutoff))
                    ORDER BY r.tenant_id,r.dept_id,r.system_name,r.sample_second,r.vehicle_id LIMIT 4096
                ) r
                GROUP BY tenant_id,dept_id,vehicle_id,system_name,bucket_second
                ORDER BY minute_offset,tenant_id,dept_id,vehicle_id,system_name LIMIT :limit
                """, new MapSqlParameterSource("cutoff", Timestamp.from(cutoff)).addValue("limit", limit),
                (row, index) -> new Bucket(row.getString(1), row.getLong(2), row.getString(3), row.getString(4),
                        cutoff.getEpochSecond() + row.getLong(5)));
    }

    public int removeLegacyMinute(String tenant, long dept, String system, String vehicle, Instant from) {
        var params = args(tenant, dept, system, vehicle, from, from.plusSeconds(60));
        int removed = jdbc.update("DELETE FROM gb2_signal_fact WHERE tenant_id=:tenant AND dept_id=:dept"
                + " AND system_name=:system AND vehicle_id=:vehicle AND source='SIMULATION'"
                + " AND recorded_at>=:from AND recorded_at<:to", params);
        jdbc.update("DELETE FROM gb2_signal_legacy_second WHERE tenant_id=:tenant AND dept_id=:dept"
                + " AND system_name=:system AND vehicle_id=:vehicle"
                + " AND sample_second>=FLOOR(UNIX_TIMESTAMP(:from)) AND sample_second<UNIX_TIMESTAMP(:to)", params);
        return removed;
    }

    private String where() {
        return " WHERE f.tenant_id=:tenant AND f.dept_id=:dept AND f.system_name=:system AND"
                + " (:vehicle='' OR f.vehicle_id=:vehicle) AND f.recorded_at>=:from AND"
                + " f.recorded_at<:to";
    }

    private String legacyWhere() {
        return " WHERE f.tenant_id=:tenant AND f.dept_id=:dept AND f.system_name=:system"
                + " AND (:vehicle='' OR f.vehicle_id=:vehicle) AND f.sample_second>=FLOOR(UNIX_TIMESTAMP(:from)) AND f.sample_second<UNIX_TIMESTAMP(:to)"
                + " AND EXISTS (SELECT 1 FROM gb2_vehicle v WHERE v.id=f.vehicle_id"
                + " AND v.tenant_id=f.tenant_id AND v.dept_id=f.dept_id)";
    }

    private MapSqlParameterSource legacyArgs(String tenant, long dept, String system, String vehicle, Instant from, Instant to) {
        return scope(tenant, dept).addValue("system", system).addValue("vehicle", vehicle)
                .addValue("from", Timestamp.from(from)).addValue("to", Timestamp.from(to));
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
