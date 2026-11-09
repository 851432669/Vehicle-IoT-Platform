package com.wisdommotor.gbos.service.business.telemetry;

import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.protocol.ProtocolSignal;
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
import java.util.*;

/** CAN解码与十六类整车读模型，接入规则和物理值均持久化，不在查询时生成信号。 */
@Service
public class SignalService {
    private final SignalMapper mapper;
    private final BusinessDocuments documents;
    private final FleetService fleet;
    private final ProtocolRegistryService protocols;

    /** 复用协议台账与资产范围，避免为每个DBC页面复制SQL和解码器。 */
    public SignalService(
            SignalMapper mapper,
            BusinessDocuments documents,
            FleetService fleet,
            ProtocolRegistryService protocols) {
        this.mapper = mapper;
        this.documents = documents;
        this.fleet = fleet;
        this.protocols = protocols;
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
        for (var frame : frames) {
            if (!Set.of("DEVICE", "SIMULATION", "IMPORT").contains(frame.source()))
                throw new BusinessFault("SOURCE_INVALID", "须明确DEVICE、SIMULATION或IMPORT来源");
            documents.require(who, DocumentTable.PROTOCOL, "version", frame.protocolId(), false);
            long canId = protocols.parseCanId(frame.canId());
            boolean extended = frame.extended() || canId > 0x7ff;
            var rules =
                    mapper.rules(
                            who.tenantId(),
                            who.deptId(),
                            frame.protocolId() + ":" + (extended ? "E" : "S") + ":" + canId);
            if (rules.isEmpty()) throw new BusinessFault("SIGNAL_RULE_REQUIRED", "该协议的CAN标识尚无解析规则");
            byte[] bytes = HexFormat.of().parseHex(frame.dataHex());
            Map<String, Map<String, Object>> systems = new LinkedHashMap<>();
            for (String json : rules) {
                var rule = documents.decode(json);
                String system = DbcSystem.resolve(required(rule, "子系统")).path();
                var fields = systems.computeIfAbsent(system, key -> new LinkedHashMap<>());
                String order = text(rule, "字节序");
                var byteOrder =
                        order.equalsIgnoreCase("MOTOROLA") || order.equals("BIG_ENDIAN")
                                ? ProtocolSignal.ByteOrder.MOTOROLA
                                : ProtocolSignal.ByteOrder.INTEL;
                int length =
                        text(rule, "帧字节数").isEmpty() ? 8 : decimal(rule, "帧字节数").intValueExact();
                var signal =
                        new ProtocolSignal(
                                canId,
                                extended,
                                length,
                                decimal(rule, "起始位").intValueExact(),
                                decimal(rule, "位长").intValueExact(),
                                decimal(rule, "分辨率"),
                                decimal(rule, "偏移量"),
                                byteOrder);
                var type = ProtocolSignal.ValueType.resolve(text(rule, "解析类型"));
                BigDecimal value =
                        type == ProtocolSignal.ValueType.FLOAT32
                                        || type == ProtocolSignal.ValueType.FLOAT64
                                ? signal.decodeFloating(bytes)
                                : signal.decode(bytes, type == ProtocolSignal.ValueType.SIGNED);
                String label = text(rule, "描述(中文)");
                if (label.isEmpty()) label = required(rule, "Signal");
                fields.put(label, value);
            }
            for (var entry : systems.entrySet())
                if (store(
                        who,
                        frame.vehicleId(),
                        frame.eventKey(),
                        entry.getKey(),
                        frame.recordedAt(),
                        frame.source(),
                        entry.getValue())) accepted++;
        }
        return accepted;
    }

    /** 列表按系统/车辆/时间在数据库分页，基础列与原前端表头一致。 */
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
                                query.offset())
                        .stream()
                        .map(
                                row -> {
                                    var values =
                                            documents.decode(
                                                    String.valueOf(row.get("values_json")));
                                    values.put(
                                            "_id",
                                            row.get("vehicle_id") + "|" + row.get("event_key"));
                                    values.put("vehicleId", row.get("vehicle_id"));
                                    values.put("车牌号", row.get("plate_no"));
                                    values.put("生产序号", row.get("serial_no"));
                                    values.put("数据时间", row.get("recorded_at"));
                                    values.put("source", row.get("source"));
                                    return values;
                                })
                        .toList();
        return new BusinessPageVo(
                rows,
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
