package com.wisdommotor.gbos.mapper.business.telemetry;

import com.wisdommotor.gbos.domain.business.telemetry.archive.CanArchiveFrame;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;

@Repository
public class CanArchiveMapper {
    public record Segment(Instant minute, String key, String sha256, int frames, int bytes) {}
    public record VehicleScope(RequestIdentity identity, String vehicle) {}
    public record Due(String protocol, Instant minute) {}

    private static final String SCOPE = "tenant_id=:tenant AND dept_id=:dept AND vehicle_id=:vehicle AND protocol_id=:protocol";
    private final NamedParameterJdbcTemplate jdbc;

    public CanArchiveMapper(DataSource dataSource) {
        jdbc = new NamedParameterJdbcTemplate(dataSource);
    }

    public List<CanArchiveFrame> hot(RequestIdentity who, String vehicle, String protocol,
                                     Instant from, Instant to, int limit, boolean lock) {
        var args = scope(who, vehicle, protocol).addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to)).addValue("limit", limit);
        return jdbc.query("""
                SELECT event_key, vehicle_id, protocol_id, can_id, channel, recorded_at,
                       received_at, source, data_hex, decoded_json, terminal_id
                FROM gb2_can_frame WHERE
                """ + SCOPE + """
                 AND received_at>=:from AND received_at<:to
                 ORDER BY received_at DESC,event_key LIMIT :limit
                """ + (lock ? " FOR UPDATE" : ""), args, (row, ignored) -> new CanArchiveFrame(
                row.getString("event_key"), row.getString("vehicle_id"), row.getString("protocol_id"),
                row.getLong("can_id"), row.getString("channel"), row.getTimestamp("recorded_at").toInstant().toString(),
                row.getTimestamp("received_at").toInstant().toString(), row.getString("source"),
                HexFormat.of().parseHex(row.getString("data_hex")), row.getString("decoded_json"), row.getString("terminal_id")));
    }

    public List<VehicleScope> vehicles() {
        return jdbc.query("SELECT tenant_id,dept_id,id FROM gb2_vehicle ORDER BY tenant_id,dept_id,id",
                (row, index) -> new VehicleScope(new RequestIdentity(row.getString(1), row.getLong(2), null),
                        row.getString(3)));
    }

    public Due due(VehicleScope vehicle, Instant from, Instant cutoff) {
        // Use the existing vehicle/received-time index, without joining string columns of different collations.
        return jdbc.query("""
                SELECT protocol_id,received_at FROM gb2_can_frame
                WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id=:vehicle
                    AND received_at>=:from AND received_at<:cutoff
                ORDER BY received_at LIMIT 1
                """, scope(vehicle.identity(), vehicle.vehicle(), "")
                        .addValue("from", Timestamp.from(from)).addValue("cutoff", Timestamp.from(cutoff)),
                (row, index) -> new Due(row.getString(1), row.getTimestamp(2).toInstant()
                        .truncatedTo(ChronoUnit.MINUTES))).stream().findFirst().orElse(null);
    }

    public List<Segment> segments(RequestIdentity who, String vehicle, String protocol, Instant from, Instant to) {
        return jdbc.query("""
                SELECT minute_start,object_key,sha256,frame_count,object_bytes
                FROM gb2_can_archive WHERE
                """ + SCOPE + """
                 AND minute_start>=:from AND minute_start<:to ORDER BY minute_start DESC
                """, scope(who, vehicle, protocol).addValue("from", Timestamp.from(from)).addValue("to", Timestamp.from(to)),
                (row, ignored) -> new Segment(row.getTimestamp("minute_start").toInstant(), row.getString("object_key"),
                        row.getString("sha256"), row.getInt("frame_count"), row.getInt("object_bytes")));
    }

    public Segment manifest(RequestIdentity who, String vehicle, String protocol, Instant minute, boolean lock) {
        return jdbc.query("""
                SELECT minute_start,object_key,sha256,frame_count,object_bytes FROM gb2_can_archive WHERE
                """ + SCOPE + " AND minute_start=:minute" + (lock ? " FOR UPDATE" : ""),
                scope(who, vehicle, protocol).addValue("minute", Timestamp.from(minute)),
                (row, ignored) -> new Segment(row.getTimestamp("minute_start").toInstant(), row.getString("object_key"),
                        row.getString("sha256"), row.getInt("frame_count"), row.getInt("object_bytes")))
                .stream().findFirst().orElse(null);
    }

    public void record(RequestIdentity who, String vehicle, String protocol, Segment segment) {
        jdbc.update("""
                INSERT INTO gb2_can_archive(tenant_id,dept_id,vehicle_id,protocol_id,minute_start,object_key,
                    sha256,frame_count,object_bytes) VALUES(:tenant,:dept,:vehicle,:protocol,:minute,:key,:sha,:frames,:bytes)
                ON DUPLICATE KEY UPDATE object_key=VALUES(object_key),sha256=VALUES(sha256),
                    frame_count=VALUES(frame_count),object_bytes=VALUES(object_bytes)
                """, scope(who, vehicle, protocol).addValue("minute", Timestamp.from(segment.minute()))
                .addValue("key", segment.key()).addValue("sha", segment.sha256()).addValue("frames", segment.frames())
                .addValue("bytes", segment.bytes()));
    }

    public Segment eventSegment(RequestIdentity who, String vehicle, String protocol, String event) {
        return jdbc.query("""
                SELECT a.minute_start,a.object_key,a.sha256,a.frame_count,a.object_bytes
                FROM gb2_can_archived_event e JOIN gb2_can_archive a
                    ON a.tenant_id=e.tenant_id AND a.dept_id=e.dept_id AND a.vehicle_id=e.vehicle_id
                    AND a.protocol_id=e.protocol_id AND a.minute_start=e.minute_start
                WHERE e.tenant_id=:tenant AND e.dept_id=:dept AND e.vehicle_id=:vehicle AND e.event_key=:event
                    AND (:protocol='' OR e.protocol_id=:protocol)
                """, scope(who, vehicle, protocol).addValue("event", event),
                (row, ignored) -> new Segment(row.getTimestamp(1).toInstant(), row.getString(2),
                        row.getString(3), row.getInt(4), row.getInt(5))).stream().findFirst().orElse(null);
    }

    public void retainEventFingerprints(RequestIdentity who, String vehicle, Instant minute, List<CanArchiveFrame> frames) {
        jdbc.batchUpdate("""
                INSERT INTO gb2_can_archived_event(tenant_id,dept_id,vehicle_id,event_key,protocol_id,minute_start,fingerprint)
                    VALUES(:tenant,:dept,:vehicle,:event,:protocol,:minute,:fingerprint)
                """, frames.stream().map(frame -> scope(who, vehicle, frame.protocolId())
                .addValue("event", frame.eventKey()).addValue("minute", Timestamp.from(minute))
                .addValue("fingerprint", new CanReceptionMapper.Payload(frame.protocolId(), frame.canId(), frame.channel(),
                        HexFormat.of().formatHex(frame.data()), frame.source(), Instant.parse(frame.recordedAt()),
                        frame.terminalId()).fingerprint())).toArray(MapSqlParameterSource[]::new));
    }

    public int removeVerifiedFrames(RequestIdentity who, String vehicle, String protocol, List<String> events) {
        return jdbc.update("DELETE FROM gb2_can_frame WHERE " + SCOPE
                + " AND event_key IN (:events)",
                scope(who, vehicle, protocol).addValue("events", events));
    }

    private MapSqlParameterSource scope(RequestIdentity who, String vehicle, String protocol) {
        return new MapSqlParameterSource("tenant", who.tenantId()).addValue("dept", who.deptId())
                .addValue("vehicle", vehicle).addValue("protocol", protocol);
    }
}
