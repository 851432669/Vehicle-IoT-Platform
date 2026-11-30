package com.wisdommotor.gbos.mapper.business.telemetry;

import com.wisdommotor.gbos.domain.business.telemetry.SignalSampleWindow;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.*;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;

@Repository
public class CanSecondMapper {
    private static final String SCOPE = "tenant_id=:tenant AND dept_id=:dept";
    private static final String VEHICLE_SYSTEM = SCOPE + " AND vehicle_id=:vehicle AND system_name=:system";
    private static final String UPSERT = """
            INSERT INTO gb2_can_second(tenant_id,dept_id,vehicle_id,system_name,sample_second,payload,updated_at)
                VALUES(:tenant,:dept,:vehicle,:system,:second,:data,:updated)
            ON DUPLICATE KEY UPDATE payload=VALUES(payload),updated_at=VALUES(updated_at)
            """;
    private final NamedParameterJdbcTemplate jdbc;

    public CanSecondMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    public Map<Key, Stored> read(RequestIdentity who, Collection<Key> keys, boolean lock) {
        var found = new HashMap<Key, Stored>();
        if (keys.isEmpty()) return found;
        var args = scope(who.tenantId(), who.deptId());
        var tuples = new StringJoiner(",");
        int n = 0;
        for (var key : keys) {
            tuples.add("(:v" + n + ",:s" + n + ",:t" + n + ")");
            args.addValue("v" + n, key.vehicle()).addValue("s" + n, key.system())
                    .addValue("t" + n, key.second());
            n++;
        }
        jdbc.query("SELECT vehicle_id,system_name,sample_second,payload,updated_at FROM gb2_can_second WHERE "
                + SCOPE + " AND (vehicle_id,system_name,sample_second) IN (" + tuples + ")"
                + (lock ? " FOR UPDATE" : ""), args, row -> {
            var key = new Key(row.getString(1), row.getString(2), row.getLong(3));
            found.put(key, new Stored(key, row.getBytes(4), row.getTimestamp(5).toInstant()));
        });
        return found;
    }

    public void save(RequestIdentity who, List<Stored> rows) {
        if (rows.isEmpty()) return;
        jdbc.batchUpdate(UPSERT, rows.stream().map(row -> scope(who.tenantId(), who.deptId())
                .addValue("vehicle", row.key().vehicle()).addValue("system", row.key().system())
                .addValue("second", row.key().second()).addValue("data", row.payload())
                .addValue("updated", Timestamp.from(row.updated()))).toArray(MapSqlParameterSource[]::new));
    }

    public List<Key> hotKeys(RequestIdentity who, String system, String vehicle, long from, long to) {
        return jdbc.query("SELECT r.vehicle_id,r.sample_second FROM gb2_can_second r WHERE r."
                        + SCOPE + " AND system_name=:system AND (:vehicle='' OR vehicle_id=:vehicle)"
                        + " AND sample_second>=:from AND sample_second<:to" + visible(),
                range(who, system, vehicle, from, to),
                (row, index) -> new Key(row.getString(1), system, row.getLong(2)));
    }

    public List<Key> reportHotCandidates(RequestIdentity who, String system, List<String> vehicles,
                                   SignalSampleWindow sampling) {
        var params = vehicleRange(who, system, vehicles, sampling.fromSecond(), sampling.toSecond())
                .addValue("bucketSeconds", sampling.bucketSeconds());
        return jdbc.query("SELECT r.vehicle_id,MIN(sample_second),MAX(sample_second) FROM gb2_can_second r WHERE r."
                        + SCOPE + " AND system_name=:system AND vehicle_id IN (:vehicles)"
                        + " AND sample_second>=:from AND sample_second<:to" + visible()
                        + " GROUP BY r.vehicle_id,(sample_second - :from) - MOD(sample_second - :from,:bucketSeconds)",
                params, (row, index) -> {
                    String vehicle = row.getString(1);
                    long first = row.getLong(2), last = row.getLong(3);
                    return first == last ? List.of(new Key(vehicle, system, last))
                            : List.of(new Key(vehicle, system, first), new Key(vehicle, system, last));
                }).stream().flatMap(Collection::stream).toList();
    }

    public List<Segment> archives(RequestIdentity who, String system, String vehicle, long from, long to) {
        return archives(who, system, "(:vehicle='' OR vehicle_id=:vehicle)", range(who, system, vehicle, from, to));
    }

    public List<Segment> archives(RequestIdentity who, String system, List<String> vehicles, long from, long to) {
        return archives(who, system, "vehicle_id IN (:vehicles)", vehicleRange(who, system, vehicles, from, to));
    }

    private List<Segment> archives(RequestIdentity who, String system, String filter, MapSqlParameterSource params) {
        return jdbc.query("SELECT r.vehicle_id,bucket_second,object_key,sha256,present_mask,source_updated_at"
                        + " FROM gb2_can_second_archive r WHERE r." + SCOPE
                        + " AND system_name=:system AND " + filter
                        + " AND bucket_second>=:from AND bucket_second<:to" + visible(),
                params, (row, index) ->
                        new Segment(new Bucket(who.tenantId(), who.deptId(), row.getString(1), system, row.getLong(2)),
                                row.getString(3), row.getString(4), row.getLong(5), row.getTimestamp(6).toInstant()));
    }

    public Segment manifest(Bucket bucket, boolean lock) {
        return jdbc.query("SELECT object_key,sha256,present_mask,source_updated_at FROM gb2_can_second_archive WHERE "
                        + VEHICLE_SYSTEM + " AND bucket_second=:minute" + (lock ? " FOR UPDATE" : ""),
                bucket(bucket), (row, index) -> new Segment(bucket, row.getString(1), row.getString(2), row.getLong(3),
                        row.getTimestamp(4).toInstant())).stream().findFirst().orElse(null);
    }

    public List<Stored> bucketRows(Bucket bucket, boolean lock) {
        return jdbc.query("SELECT sample_second,payload,updated_at FROM gb2_can_second WHERE " + VEHICLE_SYSTEM
                        + " AND sample_second>=:minute AND sample_second<:end ORDER BY sample_second"
                        + (lock ? " FOR UPDATE" : ""), bucket(bucket), (row, index) ->
                        new Stored(new Key(bucket.vehicle(), bucket.system(), row.getLong(1)), row.getBytes(2),
                                row.getTimestamp(3).toInstant()));
    }

    public List<Bucket> due(long cutoff, Instant receivedCutoff, int limit, boolean prune) {
        // 只扫描已到期的热行。预归档模式跳过没有新写入的桶。
        return jdbc.query("""
                SELECT r.tenant_id,r.dept_id,r.vehicle_id,r.system_name,
                       (FLOOR(r.sample_second / 60.0) * 60) AS bucket_at
                FROM gb2_can_second r LEFT JOIN gb2_can_second_archive a
                    ON a.tenant_id=r.tenant_id AND a.dept_id=r.dept_id AND a.vehicle_id=r.vehicle_id
                    AND a.system_name=r.system_name AND a.bucket_second=(FLOOR(r.sample_second / 60.0) * 60)
                WHERE r.sample_second<:cutoff AND r.updated_at<=:receivedCutoff
                  AND (a.bucket_second IS NULL OR r.updated_at>a.source_updated_at
                    OR :prune=1)
                GROUP BY r.tenant_id,r.dept_id,r.vehicle_id,r.system_name,(FLOOR(r.sample_second / 60.0) * 60)
                ORDER BY bucket_at LIMIT :limit
                """, new MapSqlParameterSource("cutoff", cutoff).addValue("receivedCutoff", Timestamp.from(receivedCutoff))
                        .addValue("limit", limit).addValue("prune", prune ? 1 : 0),
                (row, index) -> new Bucket(row.getString(1), row.getLong(2), row.getString(3), row.getString(4), row.getLong(5)));
    }

    public void publish(Segment segment) {
        jdbc.update("""
                INSERT INTO gb2_can_second_archive(tenant_id,dept_id,vehicle_id,system_name,bucket_second,
                    object_key,sha256,present_mask,source_updated_at)
                VALUES(:tenant,:dept,:vehicle,:system,:minute,:key,:sha,:mask,:updated)
                ON DUPLICATE KEY UPDATE object_key=VALUES(object_key),sha256=VALUES(sha256),
                    present_mask=VALUES(present_mask),source_updated_at=VALUES(source_updated_at)
                """, bucket(segment.bucket()).addValue("key", segment.objectKey()).addValue("sha", segment.sha256())
                .addValue("mask", segment.mask()).addValue("updated", Timestamp.from(segment.sourceUpdated())));
    }

    public int remove(Bucket bucket, Instant receivedCutoff) {
        return jdbc.update("DELETE FROM gb2_can_second WHERE " + VEHICLE_SYSTEM
                + " AND sample_second>=:minute AND sample_second<:end AND updated_at<=:receivedCutoff",
                bucket(bucket).addValue("receivedCutoff", Timestamp.from(receivedCutoff)));
    }

    public String vehicleName(Bucket bucket) {
        return jdbc.query("SELECT plate_no FROM gb2_vehicle WHERE " + SCOPE + " AND id=:vehicle",
                bucket(bucket), (row, index) -> row.getString(1)).stream().findFirst().orElse(null);
    }

    public Map<String, Map<String, Object>> vehicles(RequestIdentity who, Collection<String> vehicles) {
        if (vehicles.isEmpty()) return Map.of();
        var result = new HashMap<String, Map<String, Object>>();
        for (var row : jdbc.queryForList("""
                SELECT v.id,v.plate_no,JSON_UNQUOTE(JSON_EXTRACT(p.values_json,'$."生产序号"')) AS serial_no
                FROM gb2_vehicle v LEFT JOIN gb2_vehicle_profile p
                    ON v.tenant_id=p.tenant_id AND v.dept_id=p.dept_id AND v.id=p.id
                WHERE v.tenant_id=:tenant AND v.dept_id=:dept AND v.id IN (:vehicles)
                """, scope(who.tenantId(), who.deptId()).addValue("vehicles", vehicles))) {
            result.put(String.valueOf(row.get("id")), row);
        }
        return result;
    }

    private String visible() {
        return " AND EXISTS (SELECT 1 FROM gb2_vehicle v WHERE v.id=r.vehicle_id"
                + " AND v.tenant_id=r.tenant_id AND v.dept_id=r.dept_id)";
    }

    private MapSqlParameterSource bucket(Bucket bucket) {
        return scope(bucket.tenant(), bucket.department()).addValue("vehicle", bucket.vehicle())
                .addValue("system", bucket.system()).addValue("minute", bucket.minute()).addValue("end", bucket.minute() + 60);
    }

    private MapSqlParameterSource range(RequestIdentity who, String system, String vehicle, long from, long to) {
        return scope(who.tenantId(), who.deptId()).addValue("system", system)
                .addValue("vehicle", vehicle).addValue("from", from).addValue("to", to);
    }

    private MapSqlParameterSource vehicleRange(RequestIdentity who, String system, List<String> vehicles,
                                                long from, long to) {
        return scope(who.tenantId(), who.deptId()).addValue("system", system)
                .addValue("vehicles", vehicles).addValue("from", from).addValue("to", to);
    }

    private MapSqlParameterSource scope(String tenant, long department) {
        return new MapSqlParameterSource("tenant", tenant).addValue("dept", department);
    }
}
