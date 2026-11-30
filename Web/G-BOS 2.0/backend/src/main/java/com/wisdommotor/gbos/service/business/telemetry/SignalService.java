package com.wisdommotor.gbos.service.business.telemetry;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.protocol.ProtocolSignal;
import com.wisdommotor.gbos.domain.business.protocol.CanSignalDecoder;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper.Payload;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper.Presence;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper.RawFrame;
import com.wisdommotor.gbos.domain.business.protocol.bo.CanFrameBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.SignalSampleWindow;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.Change;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.Key;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanSecondPipeline;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveService;
import org.springframework.beans.factory.ObjectProvider;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.protocol.CanProtocolSnapshots;
import com.wisdommotor.gbos.service.business.protocol.ProtocolRegistryService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper.Fact;
import io.micrometer.core.instrument.Metrics;
import io.micrometer.core.instrument.Timer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** CAN解码与十六类整车读模型，接入规则和物理值均持久化，不在查询时生成信号。 */
@Service
public class SignalService {
    private static final Timer VEHICLE_LOCK = Metrics.timer("gbos.can.vehicle.lock");
    private static final Timer BATCH_WRITE = Metrics.timer("gbos.can.database.write");
    private final SignalMapper mapper;
    private final BusinessDocuments documents;
    private final FleetService fleet;
    private final ProtocolRegistryService protocols;
    private final CanReceptionMapper reception;
    private final CanSecondPipeline seconds;
    private final CanArchiveService archive;
    private final CanProtocolSnapshots snapshots;
    private final TransactionTemplate writes;
    private final boolean useSnapshots;
    private final boolean combineEventLookup;
    private final Cache<DecoderKey, Optional<PreparedRule>> decoders = Caffeine.newBuilder().maximumSize(4096).build();

    private record DecoderKey(long canId, boolean extended, String channel, String json) {}
    private record PreparedRule(String system, CanSignalDecoder.Compiled signal) {}
    public record ReceivedBatch(List<CanFrameBo> frames, Instant receivedAt) {}
    public record Ingested(int frames, int facts) {}

    /** 复用协议台账与资产范围，避免为每个DBC页面复制SQL和解码器。 */
    public SignalService(
            SignalMapper mapper,
            BusinessDocuments documents,
            FleetService fleet,
            ProtocolRegistryService protocols, CanReceptionMapper reception,
            CanProtocolSnapshots snapshots, PlatformTransactionManager transactions,
            @Value("${gbos.telemetry.experiment.protocol-snapshots:false}") boolean useSnapshots,
            @Value("${gbos.telemetry.experiment.combine-event-lookup:false}") boolean combineEventLookup, ObjectProvider<CanSecondPipeline> seconds,
            ObjectProvider<CanArchiveService> archive) {
        this.mapper = mapper;
        this.documents = documents;
        this.fleet = fleet;
        this.protocols = protocols;
        this.reception = reception;
        this.seconds = seconds.getIfAvailable();
        this.archive = archive.getIfAvailable();
        this.snapshots = snapshots;
        this.writes = new TransactionTemplate(transactions);
        this.useSnapshots = useSnapshots;
        this.combineEventLookup = combineEventLookup;
    }

    /** 标准化遥测中的子系统快照同步保存为可分页事实，普通定位不会凭空产生CAN数据。 */
    public void normalized(RequestIdentity who, List<TelemetrySampleBo> samples, boolean databaseDeduplication) {
        var facts = new ArrayList<Fact>();
        var changes = new ArrayList<Change>();
        for (var sample : samples) {
            if (sample.signals() == null || sample.signals().isEmpty()) continue;
            for (DbcSystem system : DbcSystem.values()) {
                if (sample.signals().get(system.path()) instanceof Map<?, ?> values) {
                    var fields = new LinkedHashMap<String, Object>();
                    values.forEach((key, value) -> fields.put(String.valueOf(key), value));
                    if (seconds != null) {
                        changes.add(secondChange(sample.vehicleId(), system.path(), sample.recordedAt(),
                                sample.eventKey(), sample.source(), fields));
                        continue;
                    }
                    facts.add(new Fact(sample.vehicleId(), sample.eventKey(), system.path(),
                            sample.recordedAt(), sample.source(), documents.encode(fields)));
                }
            }
        }
        if (seconds != null) {
            if (!changes.isEmpty()) {
                requireDiskBudget();
                seconds.merge(who, changes);
            }
            return;
        }
        if (facts.isEmpty()) return;
        mapper.insertIdempotent(who.tenantId(), who.deptId(), facts);
    }

    /** 小批量CAN帧按车辆排序加锁，记录幂等解码后的物理量；规则变更不改写历史。 */
    public int ingest(RequestIdentity who, List<CanFrameBo> frames) {
        return ingestAt(who, frames, Instant.now());
    }

    public int ingestAt(RequestIdentity who, List<CanFrameBo> frames, Instant received) {
        return writeBatches(who, List.of(new ReceivedBatch(frames, received))).facts();
    }

    public Ingested ingestBatches(RequestIdentity who, List<ReceivedBatch> batches) {
        return writeBatches(who, batches);
    }

    private Ingested writeBatches(RequestIdentity who, List<ReceivedBatch> batches) {
        requireDiskBudget();
        int count = 0;
        var vehicles = new TreeSet<String>();
        var events = new HashSet<String>();
        var protocolIds = new LinkedHashSet<String>();
        for (var batch : batches) {
            if (batch.frames().isEmpty())
                throw new BusinessFault("INGEST_SIZE_INVALID", "每批接入1至1000帧");
            count += batch.frames().size();
            for (var frame : batch.frames()) {
                vehicles.add(frame.vehicleId());
                events.add(frame.eventKey());
                protocolIds.add(frame.protocolId());
            }
        }
        if (count == 0 || count > 1000)
            throw new BusinessFault("INGEST_SIZE_INVALID", "每批接入1至1000帧");
        var prepared = new HashMap<String, CanProtocolSnapshots.Snapshot>();
        if (useSnapshots && !TransactionSynchronizationManager.isActualTransactionActive()) {
            for (String protocol : protocolIds) prepared.put(protocol, snapshots.get(who, protocol));
        }
        return writes.execute(status -> persist(who, batches, vehicles, events, prepared));
    }

    private Ingested persist(RequestIdentity who, List<ReceivedBatch> batches, Set<String> vehicles,
                              Set<String> events, Map<String, CanProtocolSnapshots.Snapshot> protocolSnapshots) {
        VEHICLE_LOCK.record(() -> fleet.lockForReferences(who, vehicles));
        var existing = reception.existing(who, vehicles, events);
        var archived = reception.archivedFingerprints(who, vehicles, events);
        var raw = new ArrayList<RawFrame>();
        var facts = new ArrayList<Fact>();
        var changes = new ArrayList<Change>();
        var scopes = new HashMap<String, String>();
        var ruleCache = new HashMap<String,Map<String,List<String>>>();
        var presence = new TreeMap<String, Presence>();
        for (var batch : batches) for (var frame : batch.frames()) {
            if (!Set.of("DEVICE", "SIMULATION", "IMPORT").contains(frame.source()))
                throw new BusinessFault("SOURCE_INVALID", "须明确DEVICE、SIMULATION或IMPORT来源");
            var snapshot = protocolSnapshots.get(frame.protocolId());
            String scope = snapshot == null ? scopes.computeIfAbsent(frame.protocolId(), id ->
                    text(documents.decode(documents.require(who, DocumentTable.PROTOCOL, "version", id, false).valuesJson()), "适用范围"))
                    : snapshot.scope();
            if(scope.equals("SIMULATION_ONLY") && !frame.source().equals("SIMULATION"))
                throw new BusinessFault("PROTOCOL_UNCALIBRATED","该版本仅供模拟验证，不可接入真实设备或历史实车数据");
            if(scope.equals("DRAFT"))
                throw new BusinessFault("PROTOCOL_UNCALIBRATED","协议版本尚待校准");
            long canId = protocols.parseCanId(frame.canId());
            boolean extended = frame.extended() || canId > 0x7ff;
            if(frame.source().equals("DEVICE") && (frame.terminalId()==null || frame.terminalId().isBlank()))
                throw new BusinessFault("TERMINAL_REQUIRED","设备上报须提供已绑定终端");
            if(frame.terminalId()!=null && !frame.terminalId().isBlank() && !reception.bound(who,frame.vehicleId(),frame.terminalId(),frame.recordedAt()))
                throw new BusinessFault("TERMINAL_NOT_BOUND","采集时刻的车辆终端绑定不匹配");
            var payload = new Payload(frame.protocolId(), canId, frame.channel(), frame.dataHex().toUpperCase(Locale.ROOT),
                    frame.source(), frame.recordedAt().truncatedTo(ChronoUnit.MICROS), frame.terminalId());
            String vehicleKey = frame.vehicleId().toLowerCase(Locale.ROOT);
            String event = frame.eventKey().toLowerCase(Locale.ROOT);
            var previous = existing.computeIfAbsent(vehicleKey, ignored -> new HashMap<>())
                    .putIfAbsent(event, payload);
            if (previous != null) {
                if (!payload.equals(previous))
                    throw new BusinessFault("CAN_EVENT_CONFLICT","同一事件键对应不同报文，原记录未覆盖");
                continue;
            }
            var archivedFingerprint = archived.getOrDefault(vehicleKey, Map.of()).get(event);
            if (archivedFingerprint != null) {
                if (!Arrays.equals(payload.fingerprint(), archivedFingerprint))
                    throw new BusinessFault("CAN_EVENT_CONFLICT","同一事件键对应不同报文，原记录未覆盖");
                continue;
            }
            String ruleKey = (extended ? "E" : "S") + ":" + canId;
            var rulesByFrame = snapshot == null ? ruleCache.computeIfAbsent(frame.protocolId(),
                    protocol -> mapper.rules(who.tenantId(), who.deptId(), protocol)) : snapshot.rules();
            var rules = rulesByFrame.getOrDefault(ruleKey, List.of());
            if (rules.isEmpty()) throw new BusinessFault("SIGNAL_RULE_REQUIRED", "该协议的CAN标识尚无解析规则");
            byte[] bytes = HexFormat.of().parseHex(frame.dataHex());
            Map<String, Map<String, Object>> systems = new LinkedHashMap<>();
            var decoded=new ArrayList<CanSignalDecoder.Decoded>();
            for (String json : rules) {
                var rule = decoders.get(new DecoderKey(canId, extended, frame.channel(), json), this::prepareRule);
                if (rule.isEmpty()) continue;
                var prepared = rule.orElseThrow();
                var fields = systems.computeIfAbsent(prepared.system(), key -> new LinkedHashMap<>());
                var value = prepared.signal().decode(bytes);
                decoded.add(value);
                if(fields.containsKey(value.name())) throw new BusinessFault("SIGNAL_NAME_CONFLICT","同一子系统报文存在重复信号名");
                fields.put(value.name(),value.value());
            }
            if(decoded.isEmpty()) throw new BusinessFault("SIGNAL_CHANNEL_REQUIRED","当前通道没有解析规则，请核对CAN通道");
            for (var entry : systems.entrySet()) {
                if (seconds != null) {
                    changes.add(secondChange(frame.vehicleId(), entry.getKey(), payload.recorded(),
                            frame.eventKey(), frame.source(), entry.getValue()));
                } else {
                    facts.add(new Fact(frame.vehicleId(), frame.eventKey(), entry.getKey(), payload.recorded(),
                            frame.source(), documents.encodePacked(entry.getValue())));
                }
            }
            raw.add(new RawFrame(frame.vehicleId(), frame.eventKey(), payload, batch.receivedAt(),
                    documents.encode(decoded.stream().map(SignalService::compactDecoded).toList())));
            if (!frame.source().equals("IMPORT")) {
                var latest = new Presence(frame.vehicleId(), payload.recorded(), batch.receivedAt(), payload.source());
                presence.merge(frame.vehicleId(), latest,
                        (previousPresence, candidate) -> candidate.received().isBefore(previousPresence.received())
                                ? previousPresence : candidate);
            }
        }
        BATCH_WRITE.record(() -> {
            mapper.insertIdempotent(who.tenantId(), who.deptId(), facts);
            if (seconds != null) seconds.merge(who, changes);
            reception.insert(who, raw);
            reception.touch(who, presence.values());
        });
        return new Ingested(raw.size(), facts.size() + changes.size());
    }

    private Change secondChange(String vehicle, String system, Instant at, String event, String source, Map<String, Object> fields) {
        return new Change(new Key(vehicle, system, at.getEpochSecond()), at, event, source, fields);
    }

    private void requireDiskBudget() {
        if (seconds != null && !seconds.hasDiskBudget()) {
            throw new BusinessFault("CAN_DISK_BACKPRESSURE", "归档积压导致磁盘空间不足，请稍后重试");
        }
    }

    private CanReceptionMapper.ExistingCan existingSeparately(RequestIdentity who, Set<String> vehicles, Set<String> events) {
        var frames = reception.existing(who, vehicles, events);
        var facts = new HashMap<String, Map<String, Set<String>>>();
        mapper.existingFacts(who.tenantId(), who.deptId(), vehicles, events).forEach(
                (vehicle, systems) -> facts.put(vehicle.toLowerCase(Locale.ROOT), systems));
        return new CanReceptionMapper.ExistingCan(frames, facts);
    }

    /** 保留 raw 与物理量核对契约，仅去掉空字段，降低原帧解码快照体积。 */
    private static Map<String, Object> compactDecoded(CanSignalDecoder.Decoded decoded) {
        var item = new LinkedHashMap<String, Object>();
        item.put("name", decoded.name());
        item.put("raw", decoded.raw());
        item.put("value", decoded.value());
        if (!decoded.unit().isBlank()) item.put("unit", decoded.unit());
        if (!decoded.meaning().isBlank()) item.put("meaning", decoded.meaning());
        item.put("quality", decoded.quality());
        return item;
    }

    private Optional<PreparedRule> prepareRule(DecoderKey key) {
        var rule = documents.decode(key.json());
        String channel = text(rule, "通道号");
        if (!channel.isBlank() && !channel.equals(key.channel())) return Optional.empty();
        String system = DbcSystem.resolve(required(rule, "子系统")).path();
        return Optional.of(new PreparedRule(system, CanSignalDecoder.compile(key.canId(), key.extended(), rule)));
    }

    /** 整车信号按车辆/采集秒分页，同秒的原帧可以包含不同字段。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, String system, BusinessQueryBo query) {
        system = DbcSystem.resolve(system).path();
        var window = QueryWindow.from(query.filters());
        if (seconds != null) return seconds.query(who, system, query, window);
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
        return new BusinessPageVo(
                legacyRows(rows),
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

    @Transactional(readOnly = true)
    public List<Map<String, Object>> reportSamples(
            RequestIdentity who, String system, List<String> vehicles, QueryWindow window) {
        system = DbcSystem.resolve(system).path();
        var sampling = SignalSampleWindow.forReport(window, vehicles.size());
        if (seconds != null) return seconds.reportSamples(who, system, vehicles, sampling);
        var selected = new SignalSampleWindow.Selector<Key>(sampling, key -> key);
        mapper.reportSampleCandidates(who.tenantId(), who.deptId(), system, vehicles, sampling)
                .forEach(selected::add);
        return legacyRows(mapper.readSamples(who.tenantId(), who.deptId(), system,
                window.from(), window.to(), selected.samples()));
    }

    private List<Map<String, Object>> legacyRows(List<Map<String, Object>> rows) {
        var samples = new LinkedHashMap<String, Map<String, Object>>();
        for (var row : rows) {
            var sampledAt = ((java.sql.Timestamp) row.get("recorded_at")).toInstant().truncatedTo(ChronoUnit.SECONDS);
            String key = row.get("vehicle_id") + "|" + sampledAt;
            var sample = samples.computeIfAbsent(key, ignored -> new LinkedHashMap<>());
            documents.decode(documents.unpack(String.valueOf(row.get("values_json")))).forEach((field, value) -> {
                if (value != null || !sample.containsKey(field)) sample.put(field, value);
            });
            sample.put("_id", key);
            sample.put("vehicleId", row.get("vehicle_id"));
            sample.put("车牌号", row.get("plate_no"));
            sample.put("生产序号", row.get("serial_no"));
            sample.put("数据时间", sampledAt);
            sample.put("source", row.get("source"));
        }
        return new ArrayList<>(samples.values());
    }

    /** 返回接收原帧和已持久化解析快照，不在查看时重新按新规则解码旧帧。 */
    public BusinessPageVo receptions(RequestIdentity who,BusinessQueryBo query) {
        var rows=reception.query(who,query);
        for(var row:rows) {row.put("decoded",documents.parseItems(String.valueOf(row.remove("decoded_json"))));}
        long count = reception.count(who, query);
        if (count == 0 && archive != null && reception.archivedReplayEnabled()
                && !query.value("vehicleId").isBlank() && !query.value("eventKey").isBlank()) {
            return archive.eventReceipt(who, query);
        }
        return new BusinessPageVo(rows, count, query.page(), query.pageSize());
    }

}
