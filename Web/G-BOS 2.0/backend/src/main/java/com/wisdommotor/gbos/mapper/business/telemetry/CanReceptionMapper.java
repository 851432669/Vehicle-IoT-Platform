package com.wisdommotor.gbos.mapper.business.telemetry;

import com.wisdommotor.gbos.domain.business.protocol.bo.CanFrameBo;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;
import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;

/** 保存原始帧和接收时间，监控只读每车一行快照，不扫描全部帧历史。 */
@Repository
public class CanReceptionMapper {
    private final NamedParameterJdbcTemplate jdbc;
    public CanReceptionMapper(DataSource source) { jdbc = new NamedParameterJdbcTemplate(source); }

    /** 在车辆行锁内检查重试；同一个事件键不能覆盖另一份报文。 */
    public Map<String,Object> existing(RequestIdentity who, String vehicle, String event) {
        var rows = jdbc.queryForList("SELECT protocol_id,can_id,channel,data_hex,source,recorded_at,terminal_id FROM gb2_can_frame WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id=:vehicle AND event_key=:event",
            scope(who).addValue("vehicle",vehicle).addValue("event",event));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 原帧、解析结果和在线快照与领域事实处于同一个事务。 */
    public void insert(RequestIdentity who, CanFrameBo frame, long canId, Instant received, String decoded) {
        var args = scope(who).addValue("vehicle",frame.vehicleId()).addValue("event",frame.eventKey())
            .addValue("protocol",frame.protocolId()).addValue("can",canId).addValue("channel",frame.channel())
            .addValue("terminal",frame.terminalId()).addValue("recorded",Timestamp.from(frame.recordedAt()))
            .addValue("received",Timestamp.from(received)).addValue("source",frame.source())
            .addValue("hex",frame.dataHex().toUpperCase(Locale.ROOT)).addValue("decoded",decoded);
        jdbc.update("INSERT INTO gb2_can_frame(tenant_id,dept_id,vehicle_id,event_key,protocol_id,can_id,channel,terminal_id,recorded_at,received_at,source,data_hex,decoded_json) VALUES(:tenant,:dept,:vehicle,:event,:protocol,:can,:channel,:terminal,:recorded,:received,:source,:hex,:decoded)", args);
    }

    /** 仅实际接受的新事件推进服务端接收时间，历史导入不使车辆上线。 */
    public void touch(RequestIdentity who, String vehicle, Instant recorded, Instant received, String source) {
        jdbc.update("INSERT INTO gb2_vehicle_reception(tenant_id,dept_id,vehicle_id,received_at,recorded_at,source) VALUES(:tenant,:dept,:vehicle,:received,:recorded,:source) ON DUPLICATE KEY UPDATE received_at=VALUES(received_at),recorded_at=VALUES(recorded_at),source=VALUES(source)",
            scope(who).addValue("vehicle",vehicle).addValue("received",Timestamp.from(received)).addValue("recorded",Timestamp.from(recorded)).addValue("source",source));
    }

    /** 批量回读当前组织接收快照，保留租户及组织边界。 */
    public List<Map<String,Object>> latest(RequestIdentity who) {
        return jdbc.queryForList("SELECT vehicle_id,received_at,recorded_at,source FROM gb2_vehicle_reception WHERE tenant_id=:tenant AND dept_id=:dept",scope(who));
    }

    /** 接收记录按服务端时间倒序分页，显示原帧与当时的解析结果。 */
    public List<Map<String,Object>> query(RequestIdentity who,BusinessQueryBo query) {
        return jdbc.queryForList("SELECT event_key AS _id,vehicle_id,protocol_id,can_id,channel,recorded_at,received_at,source,data_hex,decoded_json FROM gb2_can_frame WHERE tenant_id=:tenant AND dept_id=:dept AND (:vehicle='' OR vehicle_id=:vehicle) AND (:protocol='' OR protocol_id=:protocol) ORDER BY received_at DESC,event_key LIMIT :limit OFFSET :offset",queryArgs(who,query).addValue("limit",query.pageSize()).addValue("offset",query.offset()));
    }
    public long count(RequestIdentity who,BusinessQueryBo query) {
        return jdbc.queryForObject("SELECT count(*) FROM gb2_can_frame WHERE tenant_id=:tenant AND dept_id=:dept AND (:vehicle='' OR vehicle_id=:vehicle) AND (:protocol='' OR protocol_id=:protocol)",queryArgs(who,query),Long.class);
    }
    private MapSqlParameterSource queryArgs(RequestIdentity who,BusinessQueryBo query) {
        return scope(who).addValue("vehicle",query.value("vehicleId")).addValue("protocol",query.value("protocolId"));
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
