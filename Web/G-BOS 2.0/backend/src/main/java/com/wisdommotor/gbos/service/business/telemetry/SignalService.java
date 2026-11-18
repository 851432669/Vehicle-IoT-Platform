package com.wisdommotor.gbos.service.business.telemetry;

import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.protocol.ProtocolSignal;
import com.wisdommotor.gbos.domain.business.protocol.CanSignalDecoder;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.domain.business.protocol.bo.CanFrameBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.protocol.ProtocolRegistryService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** CAN解码与十六类整车读模型，接入规则和物理值均持久化，不在查询时生成信号。 */
@Service
public class SignalService {
    private final SignalMapper mapper;
    private final BusinessDocuments documents;
    private final FleetService fleet;
    private final ProtocolRegistryService protocols;
    private final CanReceptionMapper reception;

    /** 复用协议台账与资产范围，避免为每个DBC页面复制SQL和解码器。 */
    public SignalService(
            SignalMapper mapper,
            BusinessDocuments documents,
            FleetService fleet,
            ProtocolRegistryService protocols, CanReceptionMapper reception) {
        this.mapper = mapper;
        this.documents = documents;
        this.fleet = fleet;
        this.protocols = protocols;
        this.reception = reception;
    }

    /** 标准化遥测中的子系统快照同步保存为可分页事实，普通定位不会凭空产生CAN数据。 */
    public void normalized(
            RequestIdentity who,
            String vehicle,
            String event,
            Instant at,
            String source,
            Map<String, Object> signals) {
        for (DbcSystem system : DbcSystem.values()) {
            Object input = signals.get(system.path());
            if (input instanceof Map<?, ?> values) {
                var fields = new LinkedHashMap<String, Object>();
                values.forEach((key, value) -> fields.put(String.valueOf(key), value));
                store(who, vehicle, event, system.path(), at, source, fields);
            }
        }
    }

    /** 小批量CAN帧按车辆排序加锁，记录幂等解码后的物理量；规则变更不改写历史。 */
    @Transactional
    public int ingest(RequestIdentity who, List<CanFrameBo> frames) {
        if (frames.isEmpty() || frames.size() > 1000)
            throw new BusinessFault("INGEST_SIZE_INVALID", "每批接入1至1000帧");
        frames.stream()
                .map(CanFrameBo::vehicleId)
                .distinct()
                .sorted()
                .forEach(vehicle -> fleet.lockForReference(who, vehicle));
        int accepted = 0;
        var versions = new HashMap<String,Map<String,Object>>();
        var ruleCache = new HashMap<String,List<String>>();
        record Presence(Instant recorded, Instant received, String source) {}
        var presence = new HashMap<String, Presence>();
        for (var frame : frames) {
            if (!Set.of("DEVICE", "SIMULATION", "IMPORT").contains(frame.source()))
                throw new BusinessFault("SOURCE_INVALID", "须明确DEVICE、SIMULATION或IMPORT来源");
            var version=versions.computeIfAbsent(frame.protocolId(),id -> documents.decode(documents.require(who, DocumentTable.PROTOCOL, "version", id, false).valuesJson()));
            if(text(version,"适用范围").equals("SIMULATION_ONLY") && !frame.source().equals("SIMULATION"))
                throw new BusinessFault("PROTOCOL_UNCALIBRATED","该版本仅供模拟验证，不可接入真实设备或历史实车数据");
            if(text(version,"适用范围").equals("DRAFT"))
                throw new BusinessFault("PROTOCOL_UNCALIBRATED","协议版本尚待校准");
            long canId = protocols.parseCanId(frame.canId());
            boolean extended = frame.extended() || canId > 0x7ff;
            Instant received=Instant.now();
            if(frame.source().equals("DEVICE") && (frame.terminalId()==null || frame.terminalId().isBlank()))
                throw new BusinessFault("TERMINAL_REQUIRED","设备上报须提供已绑定终端");
            if(frame.terminalId()!=null && !frame.terminalId().isBlank() && !reception.bound(who,frame.vehicleId(),frame.terminalId(),frame.recordedAt()))
                throw new BusinessFault("TERMINAL_NOT_BOUND","采集时刻的车辆终端绑定不匹配");
            var previous=reception.existing(who,frame.vehicleId(),frame.eventKey());
            if(previous!=null) {
                boolean same=frame.protocolId().equals(previous.get("protocol_id")) && ((Number)previous.get("can_id")).longValue()==canId
                    && frame.channel().equals(previous.get("channel")) && frame.dataHex().equalsIgnoreCase(String.valueOf(previous.get("data_hex")))
                    && frame.source().equals(previous.get("source")) && Objects.equals(frame.terminalId(),previous.get("terminal_id"))
                    && frame.recordedAt().truncatedTo(java.time.temporal.ChronoUnit.MICROS).equals(((java.sql.Timestamp)previous.get("recorded_at")).toInstant());
                if(!same) throw new BusinessFault("CAN_EVENT_CONFLICT","同一事件键对应不同报文，原记录未覆盖");
                continue;
            }
            String ruleKey=frame.protocolId() + ":" + (extended ? "E" : "S") + ":" + canId;
            var rules =
                    ruleCache.computeIfAbsent(ruleKey,key -> mapper.rules(who.tenantId(),who.deptId(),key));
            if (rules.isEmpty()) throw new BusinessFault("SIGNAL_RULE_REQUIRED", "该协议的CAN标识尚无解析规则");
            byte[] bytes = HexFormat.of().parseHex(frame.dataHex());
            Map<String, Map<String, Object>> systems = new LinkedHashMap<>();
            var decoded=new ArrayList<CanSignalDecoder.Decoded>();
            for (String json : rules) {
                var rule = documents.decode(json);
                if(!text(rule,"通道号").isBlank() && !text(rule,"通道号").equals(frame.channel())) continue;
                String system = DbcSystem.resolve(required(rule, "子系统")).path();
                var fields = systems.computeIfAbsent(system, key -> new LinkedHashMap<>());
                var value=CanSignalDecoder.decode(canId,extended,rule,bytes);
                decoded.add(value);
                if(fields.containsKey(value.name())) throw new BusinessFault("SIGNAL_NAME_CONFLICT","同一子系统报文存在重复信号名");
                fields.put(value.name(),value.value());
            }
            if(decoded.isEmpty()) throw new BusinessFault("SIGNAL_CHANNEL_REQUIRED","当前通道没有解析规则，请核对CAN通道");
            for (var entry : systems.entrySet())
                if (store(
                        who,
                        frame.vehicleId(),
                        frame.eventKey(),
                        entry.getKey(),
                        frame.recordedAt(),
                        frame.source(),
                        entry.getValue())) accepted++;
            reception.insert(who,frame,canId,received,documents.encode(decoded));
            if (!frame.source().equals("IMPORT"))
                presence.put(frame.vehicleId(), new Presence(frame.recordedAt(), received, frame.source()));
        }
        presence.forEach((vehicle, latest) -> reception.touch(who, vehicle, latest.recorded(), latest.received(), latest.source()));
        return accepted;
    }

    /** 整车信号按车辆/采集秒分页，同秒的原帧可以包含不同字段。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, String system, BusinessQueryBo query) {
        system = DbcSystem.resolve(system).path();
        var window = QueryWindow.from(query.filters());
        var rows =
                mapper
                        .query(
                                who.tenantId(),
                                who.deptId(),
                                system,
                                query.value("vehicleId"),
                                window.from(),
                                window.to(),
                                query.pageSize(),
                                query.offset());
        var samples = new LinkedHashMap<String, Map<String, Object>>();
        for (var row : rows) {
            var sampledAt = ((java.sql.Timestamp) row.get("recorded_at")).toInstant().truncatedTo(ChronoUnit.SECONDS);
            String key = row.get("vehicle_id") + "|" + sampledAt;
            var sample = samples.computeIfAbsent(key, ignored -> new LinkedHashMap<>());
            documents.decode(String.valueOf(row.get("values_json"))).forEach((field, value) -> {
                if (value != null || !sample.containsKey(field)) sample.put(field, value);
            });
            sample.put("_id", key);
            sample.put("vehicleId", row.get("vehicle_id"));
            sample.put("车牌号", row.get("plate_no"));
            sample.put("生产序号", row.get("serial_no"));
            sample.put("数据时间", sampledAt);
            sample.put("source", row.get("source"));
        }
        return new BusinessPageVo(
                new ArrayList<>(samples.values()),
                mapper.count(
                        who.tenantId(),
                        who.deptId(),
                        system,
                        query.value("vehicleId"),
                        window.from(),
                        window.to()),
                query.page(),
                query.pageSize());
    }

    /** 返回接收原帧和已持久化解析快照，不在查看时重新按新规则解码旧帧。 */
    public BusinessPageVo receptions(RequestIdentity who,BusinessQueryBo query) {
        var rows=reception.query(who,query);
        for(var row:rows) {row.put("decoded",documents.parseItems(String.valueOf(row.remove("decoded_json"))));}
        return new BusinessPageVo(rows,reception.count(who,query),query.page(),query.pageSize());
    }

    /** 同一车辆锁下检查幂等键，SQL唯一键负责最后的一致性保护。 */
    private boolean store(
            RequestIdentity who,
            String vehicle,
            String event,
            String system,
            Instant at,
            String source,
            Map<String, Object> values) {
        if (mapper.exists(who.tenantId(), who.deptId(), vehicle, event, system)) return false;
        mapper.insert(
                who.tenantId(),
                who.deptId(),
                vehicle,
                event,
                system,
                at,
                source,
                documents.encode(values));
        return true;
    }
}
