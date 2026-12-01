package com.wisdommotor.gbos.service.business.telemetry;

import io.micrometer.core.instrument.Metrics;
import io.micrometer.core.instrument.Timer;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetrySample;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.rule.RuleEvaluationService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper.Presence;
import com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper.Event;
import com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper.Point;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

/** 标准遥测接入和回放服务；查询只读取已接收事实，接入与界面查询权限独立。 */
@Service
public class TelemetryService {
    private static final Timer VEHICLE_LOCK = Metrics.timer("gbos.position.vehicle.lock");
    private final TelemetryMapper mapper;
    private final FleetService fleet;
    private final BusinessDocuments documents;
    private final SignalService signals;
    private final RuleEvaluationService rules;
    private final com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper reception;

    /** 组合资产范围、SQL和序列化，不依赖前端演示种子。 */
    public TelemetryService(
            TelemetryMapper mapper,
            FleetService fleet,
            BusinessDocuments documents,
            SignalService signals,
            RuleEvaluationService rules, com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper reception) {
        this.mapper = mapper;
        this.fleet = fleet;
        this.documents = documents;
        this.signals = signals;
        this.rules = rules;
        this.reception = reception;
    }

    /** 小批量接入按车辆排序加锁，原子去重，允许乱序而不改写历史事实。 */
    @Transactional
    public int ingest(RequestIdentity who, List<TelemetrySampleBo> samples) {
        if (samples.isEmpty() || samples.size() > 1000)
            throw new BusinessFault("INGEST_SIZE_INVALID", "每批接入1至1000点");
        var vehicles = new TreeSet<String>();
        var events = new HashSet<String>();
        var requested = new HashSet<Event>();
        for (var sample : samples) {
            vehicles.add(sample.vehicleId());
            events.add(sample.eventKey());
            requested.add(new Event(sample.vehicleId(), sample.eventKey()));
        }
        VEHICLE_LOCK.record(() -> fleet.lockForReferences(who, vehicles));
        var seen = mapper.existing(who.tenantId(), who.deptId(), vehicles, events);
        // MySQL 字符排序规则可将不同的 Unicode 事件键视为同一事件。
        boolean databaseDeduplication = events.stream().anyMatch(key -> !TelemetryMapper.isPortableEventKey(key))
                || vehicles.stream().anyMatch(id -> !id.equals(id.toLowerCase(Locale.ROOT)))
                || !requested.containsAll(seen);
        var fresh = new ArrayList<TelemetrySampleBo>();
        var points = new ArrayList<Point>();
        var presence = new TreeMap<String, Presence>();
        Instant received = Instant.now();
        for (var sample : samples) {
            if (!Set.of("DEVICE", "SIMULATION", "IMPORT").contains(sample.source()))
                throw new BusinessFault("SOURCE_INVALID", "须明确DEVICE、SIMULATION或IMPORT来源");
            if (databaseDeduplication
                    ? mapper.exists(who.tenantId(), who.deptId(), sample.vehicleId(), sample.eventKey())
                    : !seen.add(new Event(sample.vehicleId(), sample.eventKey())))
                continue;
            var point = new Point(sample, documents.encode(sample.signals() == null ? Map.of() : sample.signals()));
            if (databaseDeduplication) mapper.insert(who.tenantId(), who.deptId(), List.of(point));
            else points.add(point);
            fresh.add(sample);
            if(sample.valid() && !sample.source().equals("IMPORT"))
                presence.put(sample.vehicleId(), new Presence(sample.vehicleId(), sample.recordedAt(), received, sample.source()));
        }
        mapper.insert(who.tenantId(), who.deptId(), points);
        mapper.upsertLatest(who.tenantId(), who.deptId(), fresh);
        signals.normalized(who, fresh, databaseDeduplication);
        reception.touch(who, presence.values());
        rules.evaluate(who, fresh);
        return fresh.size();
    }

    /** 提供算法所需的有界事实集，超出范围明确要求缩小条件，不静默截断。 */
    public List<TelemetrySample> facts(RequestIdentity who, BusinessQueryBo query) {
        QueryWindow window = QueryWindow.from(query.filters());
        if (Duration.between(window.from(), window.to()).compareTo(Duration.ofDays(31)) > 0)
            throw new BusinessFault("QUERY_TOO_LARGE", "遥测计算单次最多31天，请分段查询");
        String vehicle = query.value("vehicleId");
        if (!vehicle.isEmpty()) fleet.detail(who, vehicle);
        var rows =
                mapper.range(
                        who.tenantId(), who.deptId(), vehicle, window.from(), window.to(), 20001);
        if (rows.size() > 20000) throw new BusinessFault("QUERY_TOO_LARGE", "超过20000点，请缩小车辆或时间范围");
        return rows;
    }

    /**
     * 概览只取日汇总里程：在库里按北京自然日算每车增量，不加载原始定位点。
     * 与 {@link #facts} 的区别是后者服务明细与回放，仍保留2万点上限。
     */
    public List<Map<String, Object>> dailyMileage(
            RequestIdentity who, String vehicle, Instant from, Instant to) {
        if (!vehicle.isEmpty()) fleet.detail(who, vehicle);
        return mapper.dailyMileage(who.tenantId(), who.deptId(), vehicle, from, to);
    }

    /** 回放过滤漂移和无效点，并附带可直接导出的定位字段。 */
    public Map<String, Object> playback(RequestIdentity who, BusinessQueryBo query) {
        if (query.value("vehicleId").isEmpty()) throw new BusinessFault("FIELD_REQUIRED", "请选择车辆");
        boolean drift = !query.value("filterDrift").equals("false"),
                invalid = !query.value("filterInvalid").equals("false");
        var points =
                facts(who, query).stream()
                        .filter(point -> (!drift || !point.drift()) && (!invalid || point.valid()))
                        .toList();
        List<Map<String, Object>> stops = new ArrayList<>();
        Instant started = null;
        for (int index = 0; index < points.size(); index++) {
            var point = points.get(index);
            if (point.speed() == 0 && started == null) started = point.recordedAt();
            if (started != null && (point.speed() > 0 || index == points.size() - 1)) {
                Instant ended = point.recordedAt();
                stops.add(
                        Map.of(
                                "startedAt",
                                started,
                                "endedAt",
                                ended,
                                "durationSeconds",
                                Duration.between(started, ended).toSeconds(),
                                "longitude",
                                point.longitude(),
                                "latitude",
                                point.latitude()));
                started = null;
            }
        }
        double average = points.stream().mapToDouble(TelemetrySample::speed).average().orElse(0);
        double maximum = points.stream().mapToDouble(TelemetrySample::speed).max().orElse(0);
        return Map.of(
                "points", points, "stops", stops, "averageSpeed", average, "maxSpeed", maximum);
    }

    /** DBC查询按系统名读取已入库信号，未知信号保留空值，绝不填充随机数字。 */
    public BusinessPageVo signals(RequestIdentity who, String system, BusinessQueryBo query) {
        return signals.query(who, system, query);
    }

    public List<Map<String, Object>> reportSignalSamples(
            RequestIdentity who, String system, List<String> vehicles, QueryWindow window) {
        return signals.reportSamples(who, system, vehicles, window);
    }

    /** 对已限制规模的计算结果分页；数据库事实查询另有时间与行数上限。 */
    public BusinessPageVo page(List<Map<String, Object>> rows, BusinessQueryBo query) {
        int from = (int) Math.min(query.offset(), rows.size()),
                to = Math.min(from + query.pageSize(), rows.size());
        return new BusinessPageVo(
                rows.subList(from, to), rows.size(), query.page(), query.pageSize());
    }
}
