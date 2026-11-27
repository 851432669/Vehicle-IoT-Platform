package com.wisdommotor.gbos.mapper.business.telemetry;

import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import javax.sql.DataSource;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;

/** 保存原始帧和接收时间，监控只读每车一行快照，不扫描全部帧历史。 */
@Repository
public class CanReceptionMapper {
    public record Presence(String vehicle, Instant recorded, Instant received, String source) {}
    private static final String READ_SCOPE = " FROM gb2_can_frame WHERE tenant_id=:tenant AND dept_id=:dept"
            + " AND (:vehicle='' OR vehicle_id=:vehicle) AND (:protocol='' OR protocol_id=:protocol)"
            + " AND (:event='' OR event_key=:event)";
    private static final String TOUCH = "INSERT INTO gb2_vehicle_reception(tenant_id,dept_id,vehicle_id,received_at,recorded_at,source)"
            + " VALUES(:tenant,:dept,:vehicle,:received,:recorded,:source) ON DUPLICATE KEY UPDATE "
            + "recorded_at=CASE WHEN VALUES(received_at)>=received_at THEN VALUES(recorded_at) ELSE recorded_at END,"
            + "source=CASE WHEN VALUES(received_at)>=received_at THEN VALUES(source) ELSE source END,"
            + "received_at=GREATEST(received_at,VALUES(received_at))";
    public record Payload(String protocol, long canId, String channel, String hex, String source,
                          Instant recorded, String terminal) {
        public byte[] fingerprint() {
            try {
                var bytes = new ByteArrayOutputStream();
                try (var fields = new DataOutputStream(bytes)) {
                    fields.writeUTF(protocol);
                    fields.writeLong(canId);
                    fields.writeUTF(channel);
                    fields.writeUTF(hex.toUpperCase(Locale.ROOT));
                    fields.writeUTF(source);
                    fields.writeLong(recorded.getEpochSecond());
                    fields.writeInt(recorded.getNano());
                    fields.writeBoolean(terminal != null);
                    if (terminal != null) fields.writeUTF(terminal);
                }
                return MessageDigest.getInstance("SHA-256").digest(bytes.toByteArray());
            } catch (IOException | NoSuchAlgorithmException error) {
                throw new IllegalStateException("CAN archival fingerprint failed", error);
            }
        }
    }
    public record RawFrame(String vehicle, String event, Payload payload, Instant received, String decoded) {}
    public record ExistingCan(Map<String, Map<String, Payload>> frames,
                              Map<String, Map<String, Set<String>>> facts) {}
    private static final String INGEST_SCOPE =
            " WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id IN (:vehicles) AND event_key IN (:events)";
    private final NamedParameterJdbcTemplate jdbc;
    private final boolean archivedReplayEnabled;

    public boolean archivedReplayEnabled() {
        return archivedReplayEnabled;
    }

    public Map<String, Map<String, byte[]>> archivedFingerprints(RequestIdentity who, Set<String> vehicles, Set<String> events) {
        var found = new HashMap<String, Map<String, byte[]>>();
        if (!archivedReplayEnabled) return found;
        jdbc.query("SELECT vehicle_id,event_key,fingerprint FROM gb2_can_archived_event" + INGEST_SCOPE,
                scope(who).addValue("vehicles", vehicles).addValue("events", events), row -> {
                    found.computeIfAbsent(row.getString("vehicle_id").toLowerCase(Locale.ROOT), ignored -> new HashMap<>())
                            .put(row.getString("event_key").toLowerCase(Locale.ROOT), row.getBytes("fingerprint"));
                });
        return found;
    }

    public boolean hasArchivedVehicle(String tenant, String vehicle) {
        if (!archivedReplayEnabled) return false;
        var args = new MapSqlParameterSource("tenant", tenant).addValue("vehicle", vehicle);
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM gb2_can_archived_event WHERE tenant_id=:tenant AND vehicle_id=:vehicle)
                    OR EXISTS(SELECT 1 FROM gb2_can_second_archive WHERE tenant_id=:tenant AND vehicle_id=:vehicle)
                """, args, Boolean.class));
    }
    @Autowired
    public CanReceptionMapper(DataSource source,
                              @Value("${gbos.can-archive.replay-index-enabled:false}") boolean archivedReplayEnabled) {
        jdbc = new NamedParameterJdbcTemplate(source);
        this.archivedReplayEnabled = archivedReplayEnabled;
    }

    public CanReceptionMapper(DataSource source) {
        this(source, false);
    }

    /** 在车辆行锁内检查重试；同一个事件键不能覆盖另一份报文。 */
    public Map<String, Map<String, Payload>> existing(RequestIdentity who, Set<String> vehicles, Set<String> events) {
        var found = new HashMap<String, Map<String, Payload>>();
        jdbc.query("SELECT vehicle_id,event_key,protocol_id,can_id,channel,data_hex,source,recorded_at,terminal_id"
                + " FROM gb2_can_frame" + INGEST_SCOPE,
            scope(who).addValue("vehicles", vehicles).addValue("events", events), row -> {
                found.computeIfAbsent(row.getString("vehicle_id").toLowerCase(Locale.ROOT), ignored -> new HashMap<>())
                    .put(row.getString("event_key").toLowerCase(Locale.ROOT), existingPayload(row));
            });
        return found;
    }

    public ExistingCan existingFramesAndFacts(RequestIdentity who, Set<String> vehicles, Set<String> events) {
        var frames = new HashMap<String, Map<String, Payload>>();
        var facts = new HashMap<String, Map<String, Set<String>>>();
        jdbc.query("SELECT vehicle_id,event_key,protocol_id,can_id,channel,data_hex,source,recorded_at,terminal_id,"
                        + " NULL AS system_name FROM gb2_can_frame" + INGEST_SCOPE
                        + " UNION ALL SELECT vehicle_id,event_key,NULL,NULL,NULL,NULL,NULL,NULL,NULL,system_name"
                        + " FROM gb2_signal_fact" + INGEST_SCOPE,
                scope(who).addValue("vehicles", vehicles).addValue("events", events), row -> {
                    String vehicle = row.getString("vehicle_id").toLowerCase(Locale.ROOT);
                    String event = row.getString("event_key").toLowerCase(Locale.ROOT);
                    String system = row.getString("system_name");
                    if (system == null) {
                        frames.computeIfAbsent(vehicle, ignored -> new HashMap<>()).put(event, existingPayload(row));
                    } else {
                        facts.computeIfAbsent(vehicle, ignored -> new HashMap<>())
                                .computeIfAbsent(event, ignored -> new HashSet<>()).add(system);
                    }
                });
        return new ExistingCan(frames, facts);
    }

    private Payload existingPayload(ResultSet row) throws SQLException {
        return new Payload(row.getString("protocol_id"), row.getLong("can_id"),
                row.getString("channel"), row.getString("data_hex").toUpperCase(Locale.ROOT),
                row.getString("source"), row.getTimestamp("recorded_at").toInstant(), row.getString("terminal_id"));
    }

    /** 原帧、解析结果和在线快照与领域事实处于同一个事务。 */
    public void insert(RequestIdentity who, List<RawFrame> frames) {
        if (frames.isEmpty()) return;
        var args = frames.stream().map(frame -> {
            var payload = frame.payload();
            return scope(who).addValue("vehicle",frame.vehicle()).addValue("event",frame.event())
                .addValue("protocol",payload.protocol()).addValue("can",payload.canId()).addValue("channel",payload.channel())
                .addValue("terminal",payload.terminal(), java.sql.Types.VARCHAR).addValue("recorded",Timestamp.from(payload.recorded()))
                .addValue("received",Timestamp.from(frame.received())).addValue("source",payload.source())
                .addValue("hex",payload.hex()).addValue("decoded",frame.decoded());
        }).toArray(SqlParameterSource[]::new);
        jdbc.batchUpdate("INSERT INTO gb2_can_frame(tenant_id,dept_id,vehicle_id,event_key,protocol_id,can_id,channel,terminal_id,recorded_at,received_at,source,data_hex,decoded_json) VALUES(:tenant,:dept,:vehicle,:event,:protocol,:can,:channel,:terminal,:recorded,:received,:source,:hex,:decoded)", args);
    }

    /** 仅实际接受的新事件推进服务端接收时间，历史导入不使车辆上线。 */
    public void touch(RequestIdentity who, Collection<Presence> points) {
        if (points.isEmpty()) return;
        jdbc.batchUpdate(TOUCH, points.stream().map(point -> presenceArgs(who, point)).toArray(SqlParameterSource[]::new));
    }

    private MapSqlParameterSource presenceArgs(RequestIdentity who, Presence point) {
        return scope(who).addValue("vehicle", point.vehicle()).addValue("received", Timestamp.from(point.received()))
                .addValue("recorded", Timestamp.from(point.recorded())).addValue("source", point.source());
    }

    /** 批量回读当前组织接收快照，保留租户及组织边界。 */
    public List<Map<String,Object>> latest(RequestIdentity who) {
        return jdbc.queryForList("SELECT vehicle_id,received_at,recorded_at,source FROM gb2_vehicle_reception WHERE tenant_id=:tenant AND dept_id=:dept",scope(who));
    }

    /** 接收记录按服务端时间倒序分页，显示原帧与当时的解析结果。 */
    public List<Map<String,Object>> query(RequestIdentity who,BusinessQueryBo query) {
        return jdbc.queryForList("SELECT event_key AS _id,vehicle_id,protocol_id,can_id,channel,recorded_at,received_at,source,data_hex,decoded_json"
                + READ_SCOPE + " ORDER BY received_at DESC,event_key LIMIT :limit OFFSET :offset",
                queryArgs(who,query).addValue("limit",query.pageSize()).addValue("offset",query.offset()));
    }
    public long count(RequestIdentity who,BusinessQueryBo query) {
        return jdbc.queryForObject("SELECT count(*)" + READ_SCOPE,queryArgs(who,query),Long.class);
    }
    private MapSqlParameterSource queryArgs(RequestIdentity who,BusinessQueryBo query) {
        return scope(who).addValue("vehicle",query.value("vehicleId")).addValue("protocol",query.value("protocolId"))
                .addValue("event",query.value("eventKey"));
    }

    /** 实车接入要求处于有效期内的车辆终端绑定；模拟可显式不带终端。 */
    public boolean bound(RequestIdentity who, String vehicle, String terminal, Instant at) {
        return jdbc.queryForObject("SELECT count(*) FROM gb2_binding WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id=:vehicle AND terminal_id=:terminal AND starts_at<=:at AND (ends_at IS NULL OR ends_at>:at)",
            scope(who).addValue("vehicle",vehicle).addValue("terminal",terminal).addValue("at",Timestamp.from(at)),Long.class)>0;
    }

    private MapSqlParameterSource scope(RequestIdentity who) {
        return new MapSqlParameterSource("tenant",who.tenantId()).addValue("dept",who.deptId());
    }
}
