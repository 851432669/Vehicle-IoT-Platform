package com.wisdommotor.gbos.service.business.rule;

import com.wisdommotor.gbos.domain.business.alarm.bo.AlarmEventBo;
import com.wisdommotor.gbos.domain.business.command.bo.QueueCommandBo;
import com.wisdommotor.gbos.domain.business.geofence.FenceGeometry;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.command.CommandService;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.geofence.FenceService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.mapper.business.rule.RuleRuntimeMapper;
import org.springframework.stereotype.Service;

import java.time.*;
import java.util.*;
import java.util.stream.Collectors;

/** 实时规则闭环：连续超速/驾驶、围栏进出及围栏超速形成真实报警事实与恢复事件。 */
@Service
public class RuleEvaluationService {
    private final RuleRuntimeMapper mapper;
    private final BusinessDocuments documents;
    private final AlarmEventService alarms;
    private final FenceService geometry;
    private final CommandService commands;

    /** 仅组合领域服务，执行在遥测接入已有事务与车辆行锁之内。 */
    public RuleEvaluationService(
            RuleRuntimeMapper mapper,
            BusinessDocuments documents,
            AlarmEventService alarms,
            FenceService geometry,
            CommandService commands) {
        this.mapper = mapper;
        this.documents = documents;
        this.alarms = alarms;
        this.geometry = geometry;
        this.commands = commands;
    }

    /** 批内按设备时间排序；迟到点保留为历史事实，但不倒退已发出的实时报警。 */
    public void evaluate(RequestIdentity who, List<TelemetrySampleBo> samples) {
        if (samples.isEmpty() || !mapper.hasRules(who.tenantId(), who.deptId())) {
            return;
        }
        var vehicles =
                samples.stream().collect(Collectors.groupingBy(TelemetrySampleBo::vehicleId));
        for (var entry : vehicles.entrySet()) {
            String vehicle = entry.getKey();
            var rules = mapper.rules(who.tenantId(), who.deptId(), vehicle);
            Map<String, Map<String, Object>> states = new HashMap<>();
            for (var row : mapper.states(who.tenantId(), who.deptId(), vehicle))
                states.put(
                        String.valueOf(row.get("rule_id")),
                        documents.decode(String.valueOf(row.get("state_json"))));
            var points =
                    entry.getValue().stream()
                            .filter(point -> point.valid() && !point.drift())
                            .sorted(
                                    Comparator.comparing(TelemetrySampleBo::recordedAt)
                                            .thenComparing(TelemetrySampleBo::eventKey))
                            .toList();
            for (var rule : rules) {
                String id = String.valueOf(rule.get("id"));
                var config = documents.decode(String.valueOf(rule.get("values_json")));
                var state = new LinkedHashMap<>(states.getOrDefault(id, Map.of()));
                for (var point : points) {
                    Instant last = instant(state, "lastAt");
                    if (last != null && !point.recordedAt().isAfter(last)) continue;
                    if (last != null
                            && Duration.between(last, point.recordedAt()).toSeconds() > 300) {
                        finish(who, state, point, last, "数据中断，结束连续区间");
                        state.remove("since");
                        state.remove("inside");
                    }
                    if (rule.get("category").equals("FENCE")) fence(who, id, config, state, point);
                    else platform(who, id, String.valueOf(rule.get("kind")), config, state, point);
                    state.put("lastAt", point.recordedAt().toString());
                }
                states.put(id, state);
            }
            var changed = new LinkedHashMap<String, String>();
            states.forEach((id, state) -> changed.put(id, documents.encode(state)));
            mapper.save(who.tenantId(), who.deptId(), vehicle, changed);
        }
    }

    /** 平台时段支持跨午夜，连续驾驶与超速分别使用已配置的持续秒数。 */
    private void platform(
            RequestIdentity who,
            String id,
            String kind,
            Map<String, Object> config,
            Map<String, Object> state,
            TelemetrySampleBo point) {
        LocalTime now = point.recordedAt().atZone(ZoneId.of("Asia/Shanghai")).toLocalTime();
        String from = text(config, "开始时间"), to = text(config, "结束时间");
        boolean active = !text(config, "状态").equals("无效");
        if (!from.isEmpty() && !to.isEmpty()) {
            LocalTime start = LocalTime.parse(from), end = LocalTime.parse(to);
            active &=
                    start.equals(end)
                            || (start.isBefore(end)
                                    ? !now.isBefore(start) && !now.isAfter(end)
                                    : !now.isBefore(start) || !now.isAfter(end));
        }
        boolean condition =
                active
                        && (kind.equals("疲劳驾驶")
                                ? point.accOn() && point.speed() > 0
                                : point.speed() > decimal(config, "报警限速值(km/h)").doubleValue());
        continuous(
                who,
                id,
                config,
                state,
                point,
                condition,
                kind.equals("疲劳驾驶") ? "疲劳驾驶(平台)" : "超速报警(平台)",
                decimal(config, "持续时长(秒)").longValueExact());
    }

    /** 围栏有效期和坐标系必须匹配；SCREEN仅使用明确提供的模拟屏幕位置。 */
    private void fence(
            RequestIdentity who,
            String id,
            Map<String, Object> config,
            Map<String, Object> state,
            TelemetrySampleBo point) {
        LocalDate day = point.recordedAt().atZone(ZoneId.of("Asia/Shanghai")).toLocalDate();
        LocalDate from = date(config, "start"), to = date(config, "end");
        if (from != null && day.isBefore(from) || to != null && day.isAfter(to)) {
            finish(who, state, point, point.recordedAt(), "围栏有效期外");
            state.remove("since");
            state.remove("inside");
            return;
        }
        boolean geographic = text(config, "coordinateSystem").equals("WGS84");
        FenceGeometry.Point position = new FenceGeometry.Point(point.longitude(), point.latitude());
        if (!geographic) {
            Object input = point.signals() == null ? null : point.signals().get("screenPosition");
            if (!(input instanceof Map<?, ?> value)) return;
            position =
                    new FenceGeometry.Point(
                            Double.parseDouble(String.valueOf(value.get("x"))),
                            Double.parseDouble(String.valueOf(value.get("y"))));
        }
        boolean inside =
                FenceGeometry.contains(
                        text(config, "kind"),
                        geometry.points(config.get("points")),
                        position,
                        decimal(config, "routeTolerance").doubleValue(),
                        geographic);
        Object previous = state.get("inside");
        String alarm = inside ? "进入围栏报警" : "离开围栏报警";
        String option = inside ? "进区域报警到" : "出区域报警到";
        if (previous instanceof Boolean old
                && old != inside
                && text(config, "alarms").contains(option)) {
            String key = "FENCE:" + id + ":" + point.recordedAt().toEpochMilli();
            alarms.ingest(
                    who,
                    new AlarmEventBo(
                            key,
                            point.vehicleId(),
                            point.recordedAt(),
                            point.recordedAt(),
                            alarm,
                            1,
                            point.speed(),
                            text(config, "name"),
                            "PLATFORM",
                            "中",
                            null));
            if (text(config, "alarms").contains(option + "驾驶员"))
                notifyDriver(who, key, point, alarm + "：" + text(config, "name"));
        }
        state.put("inside", inside);
        continuous(
                who,
                id,
                config,
                state,
                point,
                inside
                        && point.speed() > decimal(config, "limit").doubleValue()
                        && text(config, "alarms").contains("超速报警到"),
                "围栏超速",
                decimal(config, "duration").longValueExact());
    }

    /** 达到连续时间才产生一次报警，条件恢复时只补结束时间，不替用户结案。 */
    private void continuous(
            RequestIdentity who,
            String id,
            Map<String, Object> config,
            Map<String, Object> state,
            TelemetrySampleBo point,
            boolean condition,
            String type,
            long duration) {
        if (!condition) {
            finish(who, state, point, point.recordedAt(), "条件恢复");
            state.remove("since");
            return;
        }
        Instant since = instant(state, "since");
        if (since == null) {
            since = point.recordedAt();
            state.put("since", since.toString());
        }
        if (!state.containsKey("eventKey")
                && Duration.between(since, point.recordedAt()).getSeconds() >= duration) {
            String key = "RULE:" + id + ":" + since.toEpochMilli();
            String name = text(config, "策略名称");
            if (name.isEmpty()) name = text(config, "name");
            alarms.ingest(
                    who,
                    new AlarmEventBo(
                            key,
                            point.vehicleId(),
                            since,
                            null,
                            type,
                            1,
                            point.speed(),
                            name,
                            "PLATFORM",
                            "中",
                            null));
            state.put("eventKey", key);
            state.put("eventType", type);
            if (text(config, "alarms").contains("超速报警到驾驶员"))
                notifyDriver(who, key, point, type + "：" + name);
        }
    }

    /** 补充相同事件键的恢复事实，重传不会生成第二个报警。 */
    private void finish(
            RequestIdentity who,
            Map<String, Object> state,
            TelemetrySampleBo point,
            Instant endedAt,
            String reason) {
        if (!state.containsKey("eventKey")) return;
        Instant since = instant(state, "since");
        alarms.ingest(
                who,
                new AlarmEventBo(
                        text(state, "eventKey"),
                        point.vehicleId(),
                        since,
                        endedAt,
                        text(state, "eventType"),
                        1,
                        point.speed(),
                        reason,
                        "PLATFORM",
                        "中",
                        null));
        state.remove("eventKey");
        state.remove("eventType");
    }

    /** 驾驶员通知进入独立持久化命令流程，通道状态不会伪装成已送达。 */
    private void notifyDriver(
            RequestIdentity who, String event, TelemetrySampleBo point, String content) {
        commands.queueNotification(
                who,
                new QueueCommandBo(
                        event,
                        List.of(point.vehicleId()),
                        "MESSAGE",
                        Map.of("content", content, "source", "PLATFORM")));
    }

    /** 运行状态使用明确UTC字符串，避免序列化器日期格式影响连续时长。 */
    private Instant instant(Map<String, Object> state, String field) {
        String value = text(state, field);
        return value.isEmpty() ? null : Instant.parse(value);
    }
}
