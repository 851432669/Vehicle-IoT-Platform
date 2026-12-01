package com.wisdommotor.gbos.service.business.maintenance;

import com.wisdommotor.gbos.domain.business.maintenance.vo.RepairWorkOrders.*;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.mapper.business.maintenance.RepairWorkOrderMapper;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
@Transactional(readOnly = true)
public class RepairWorkOrderService {
    private static final Duration REPEAT_WINDOW = Duration.ofDays(7);
    private static final Duration ALARM_WINDOW = Duration.ofMinutes(10);
    private static final Duration REVIEW_OBSERVATION_DELAY = Duration.ofMinutes(15);
    private final RepairWorkOrderMapper mapper;
    private final AlarmEventService alarms;
    private final TelemetryService telemetry;

    public RepairWorkOrderService(RepairWorkOrderMapper mapper, AlarmEventService alarms, TelemetryService telemetry) {
        this.mapper = mapper;
        this.alarms = alarms;
        this.telemetry = telemetry;
    }

    public List<Candidate> candidates(RequestIdentity who, boolean manage) {
        Instant to = now();
        return mapper.candidates(who, manage, to.minus(REPEAT_WINDOW), to);
    }

    public OrderPage list(RequestIdentity who, boolean manage, String state, int page) {
        if (page < 1 || page > 1000) throw invalid("工单页码须为 1 至 1000");
        String status = state.isBlank() ? "" : readState(state).name();
        var rows = mapper.orders(who, manage, status, (page - 1) * 30);
        return new OrderPage(rows.subList(0, Math.min(30, rows.size())), rows.size() > 30);
    }

    public Detail detail(RequestIdentity who, boolean manage, String id) {
        var order = requireOrder(who, id);
        boolean inScope = mapper.vehicleAllowed(who, order.vehicleId(), manage);
        boolean assigned = assigned(who, order);
        if (!inScope && !assigned) throw inaccessible();
        return new Detail(order, mapper.history(who, id), inScope, assigned);
    }

    public Evidence evidence(RequestIdentity who, boolean manage, String alarmId, String subsystem) {
        var alarm = alarms.detail(who, identifier(alarmId));
        String vehicle = Objects.toString(alarm.get("vehicleId"), "");
        if (!mapper.vehicleAllowed(who, vehicle, manage)) throw inaccessible();
        return readEvidence(who, alarmId, alarm, subsystem);
    }

    public Evidence orderEvidence(RequestIdentity who, boolean manage, String id) {
        var order = detail(who, manage, id).order();
        return readEvidence(who, order.alarmId(), alarms.detail(who, order.alarmId()), order.subsystem());
    }

    @Transactional
    public Detail dispatch(RequestIdentity who, boolean manage, String alarmId, String subsystem,
                           String account, String instruction, boolean reviewed) {
        if (!reviewed) throw invalid("请先核对报警时间窗证据");
        var evidence = evidence(who, manage, alarmId, subsystem);
        if (evidence.repetitions() < 2) throw invalid("同车同故障码在报警前七天内须至少出现两次");
        if (evidence.samples().isEmpty()) throw invalid("当前时间窗缺少对应数据，请补查有记录的子系统");
        Long assignee = mapper.account(who, requireAccount(account), true);
        if (assignee == null) throw invalid("接单人须为同组织有效账号并具有维修权限");
        String note = note(instruction), id = UUID.randomUUID().toString();
        Instant at = now();
        try {
            mapper.insert(who, id, evidence, assignee, at);
        } catch (DuplicateKeyException ex) {
            throw new BusinessFault("WORK_ORDER_CONFLICT", "同一报警或该车同故障码已有工单");
        }
        mapper.log(who, id, 0, "DISPATCHED", note, at);
        return detail(who, manage, id);
    }

    @Transactional
    public Detail recordRepair(RequestIdentity who, boolean manage, String id, long version, String result) {
        var current = detail(who, manage, id);
        if (!current.assignedToMe()) throw inaccessible();
        var order = current.order();
        requireState(order, version, State.DISPATCHED);
        return apply(who, manage, order, State.WAITING_REVIEW, "REPAIR_RECORDED", note(result), now());
    }

    public Check reviewEvidence(RequestIdentity who, boolean manage, String id) {
        return calculateReview(who, requireReviewer(who, manage, id), now());
    }

    @Transactional
    public Detail review(RequestIdentity who, boolean manage, String id, long version,
                         boolean close, String conclusion) {
        var order = requireReviewer(who, manage, id);
        requireState(order, version, State.WAITING_REVIEW);
        Instant at = now();
        String note = note(conclusion);
        if (!close) return apply(who, manage, order, State.DISPATCHED, "RETURNED", note, at);
        var check = calculateReview(who, order, at);
        if (!check.canClose()) {
            throw invalid(check.recurrences() > 0 ? "维修后有同码复发，请退回处理"
                    : "复查证据不足。维修满十五分钟后至少须有两条同类子系统采样");
        }
        String audited = "复查截至 " + at + "，同码复发 " + check.recurrences() + " 次，"
                + "同类子系统采样 " + check.observedSamples() + " 条。 " + note;
        return apply(who, manage, order, State.CLOSED, "CLOSED", audited, at);
    }

    public List<Grant> grants(RequestIdentity who, String account) {
        return mapper.grants(who, requireAccount(account));
    }

    @Transactional
    public List<Grant> grant(RequestIdentity who, String account, String vehicle, boolean enabled) {
        String login = requireAccount(account);
        Long user = mapper.account(who, login, false);
        if (user == null || !mapper.vehicleAllowed(who, identifier(vehicle), true)) throw inaccessible();
        mapper.grant(who, user, vehicle, enabled);
        return mapper.grants(who, login);
    }

    private Evidence readEvidence(RequestIdentity who, String alarmId, Map<String, Object> alarm, String subsystem) {
        String vehicle = Objects.toString(alarm.get("vehicleId"), "");
        String code = Objects.toString(alarm.get("原始故障码"), "");
        if (code.isBlank()) throw invalid("该报警没有可用于工单的原始故障码");
        Instant at = (Instant) alarm.get("报警开始时间");
        Instant current = now();
        if (at.isAfter(current)) throw invalid("报警时间晚于当前时间");
        boolean sim = "SIMULATION".equalsIgnoreCase(Objects.toString(alarm.get("报警来源"), ""));
        var path = DbcSystem.resolve(subsystem == null || subsystem.isBlank() ? "vehicleControlUnit" : subsystem).path();
        Instant from = at.minus(ALARM_WINDOW), to = at.plus(ALARM_WINDOW);
        if (to.isAfter(current)) to = current;
        var samples = new ArrayList<>(samples(who, vehicle, path, from, at, 10, sim).reversed());
        samples.addAll(samples(who, vehicle, path, at, to, 10, sim).reversed());
        long repeats = mapper.occurrences(who, vehicle, code, sim, at.minus(REPEAT_WINDOW), at.plusMillis(1));
        return new Evidence(alarmId, vehicle, Objects.toString(alarm.get("车辆"), vehicle), code,
                path, at, from, to, repeats, sim, samples);
    }

    private Check calculateReview(RequestIdentity who, Order order, Instant at) {
        var repaired = order.repairedAt();
        Instant from = repaired.plus(REVIEW_OBSERVATION_DELAY);
        Instant cap = at.minus(Duration.ofHours(24));
        if (from.isBefore(cap)) from = cap;
        long recurrences = mapper.occurrences(who, order.vehicleId(), order.code(), order.simulated(), repaired, at);
        int observations = (int) samples(who, order.vehicleId(), order.subsystem(), from, at, 20, order.simulated()).stream()
                .map(row -> row.get("数据时间")).distinct().count();
        var recent = recurrences == 0 ? List.<String>of()
                : mapper.recentAlarmIds(who, order.vehicleId(), order.code(), order.simulated(), repaired, at);
        return new Check(repaired, from, at, recurrences, observations, recurrences == 0 && observations >= 2, recent);
    }

    private List<Map<String, Object>> samples(RequestIdentity who, String vehicle, String subsystem, Instant from,
                                               Instant to, int limit, boolean simulated) {
        if (!from.isBefore(to)) return List.of();
        return telemetry.signals(who, subsystem, new BusinessQueryBo(1, limit, Map.of(
                "vehicleId", vehicle, "from", from.toString(), "to", to.toString()))).rows().stream()
                .filter(row -> {
                    String source = Objects.toString(row.get("source"), "");
                    return !source.isBlank() && simulated == source.equalsIgnoreCase("SIMULATION");
                }).filter(row -> row.get("数据时间") instanceof Instant stamp && !stamp.isBefore(from) && stamp.isBefore(to))
                .toList();
    }

    private Order requireReviewer(RequestIdentity who, boolean manage, String id) {
        var current = detail(who, manage, id);
        if (!current.inVehicleScope() || current.assignedToMe()) throw inaccessible();
        if (current.order().state() != State.WAITING_REVIEW) throw conflict();
        return current.order();
    }

    private Order requireOrder(RequestIdentity who, String id) {
        var order = mapper.order(who, identifier(id));
        if (order == null) throw inaccessible();
        return order;
    }

    private Detail apply(RequestIdentity who, boolean manage, Order order, State target, String action,
                         String note, Instant at) {
        if (!mapper.transition(who, order, target, at)) throw conflict();
        mapper.log(who, order.id(), order.version() + 1, action, note, at);
        return detail(who, manage, order.id());
    }

    private void requireState(Order order, long version, State expected) {
        if (order.version() != version || order.state() != expected) throw conflict();
    }

    private boolean assigned(RequestIdentity who, Order order) {
        return order.assigneeId().equals(Long.toString(who.userId()));
    }

    private State readState(String state) {
        try {
            return State.valueOf(state);
        } catch (IllegalArgumentException error) {
            throw invalid("工单状态无效");
        }
    }

    private static String identifier(String input) {
        if (input == null || input.isBlank() || input.length() > 64) throw invalid("标识无效");
        return input;
    }

    private static String requireAccount(String input) {
        if (input == null || input.isBlank() || input.strip().length() > 30) throw invalid("请输入完整登录账号");
        return input.strip().toLowerCase(Locale.ROOT);
    }

    private static String note(String input) {
        if (input == null || input.isBlank() || input.strip().length() > 1750)
            throw invalid("说明须包含 1 至 1750 个字符");
        return input.strip();
    }

    private static BusinessFault invalid(String message) {
        return new BusinessFault("QUERY_INVALID", message);
    }

    private static BusinessFault inaccessible() {
        return new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "当前账号无权访问此工单、车辆或操作");
    }

    private static BusinessFault conflict() {
        return new BusinessFault("WORK_ORDER_CONFLICT", "工单状态已变化，请刷新后重试");
    }

    private static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MILLIS);
    }
}
