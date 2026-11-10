package com.wisdommotor.gbos.service.business.command;

import com.wisdommotor.gbos.domain.business.command.bo.CommandReceiptBo;
import com.wisdommotor.gbos.domain.business.command.bo.QueueCommandBo;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.mapper.business.command.CommandMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.protocol.ProtocolLogService;
import com.wisdommotor.gbos.service.business.support.BusinessValues;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

/** 设备命令与消息的持久化发送流程；排队、网关发送、ACK和执行结果严格区分。 */
@Service
@Transactional
public class CommandService {
    private final CommandMapper mapper;
    private final FleetService fleet;
    private final FleetMapper bindings;
    private final BusinessDocuments documents;
    private final ProtocolLogService logs;

    /** 通过数据库队列解耦HTTP线程和设备通道，不创建每请求线程或内存队列。 */
    public CommandService(
            CommandMapper mapper,
            FleetService fleet,
            FleetMapper bindings,
            BusinessDocuments documents,
            ProtocolLogService logs) {
        this.mapper = mapper;
        this.fleet = fleet;
        this.bindings = bindings;
        this.documents = documents;
        this.logs = logs;
    }

    /** 批量确认保持幂等，同一键不同载荷返回冲突，禁止重复下发。 */
    public List<Map<String, Object>> queue(RequestIdentity who, QueueCommandBo input) {
        if (input.requestKey().startsWith("AUTO:"))
            throw new BusinessFault("COMMAND_INVALID", "AUTO前缀保留给平台通知");
        return queueInternal(who, input, true);
    }

    /** 自动通知可以记录无法送达的状态，不因未安装终端丢弃已经接收的报警事实。 */
    public List<Map<String, Object>> queueNotification(RequestIdentity who, QueueCommandBo input) {
        return queueInternal(
                who,
                new QueueCommandBo(
                        "AUTO:" + input.requestKey(),
                        input.vehicleIds(),
                        input.type(),
                        input.payload()),
                false);
    }

    /** 用户下发严格预检，内部通知保留真实失败结果；该选项不来自请求字段。 */
    private List<Map<String, Object>> queueInternal(
            RequestIdentity who, QueueCommandBo input, boolean requireTerminal) {
        if (!Set.of(
                        "READ_VERSION",
                        "APPLY_PROTOCOL",
                        "CUSTOM",
                        "MESSAGE",
                        "MEDIA_INVENTORY",
                        "MEDIA_UPLOAD")
                .contains(input.type())) throw new BusinessFault("COMMAND_INVALID", "未知指令类型");
        var targets = input.vehicleIds().stream().distinct().sorted().toList();
        String intent =
                documents.encode(
                        Map.of(
                                "targets",
                                targets,
                                "type",
                                input.type(),
                                "payload",
                                new TreeMap<>(input.payload())));
        if (!intent.equals(
                mapper.reserveBatch(
                        who.tenantId(), who.deptId(), who.userId(), input.requestKey(), intent)))
            throw new BusinessFault("COMMAND_IDEMPOTENCY_CONFLICT", "同一请求键不能用于不同车辆或指令");
        var previous = mapper.batch(who.tenantId(), who.deptId(), who.userId(), input.requestKey());
        if (!previous.isEmpty()) return previous.stream().map(this::view).toList();
        var dispatched = new LinkedHashMap<String, Object>(input.payload());
        if (input.type().equals("APPLY_PROTOCOL")) {
            var protocol =
                    documents.require(
                            who,
                            DocumentTable.PROTOCOL,
                            "version",
                            BusinessValues.required(input.payload(), "protocolId"),
                            true);
            var resolution =
                    documents.require(
                            who,
                            DocumentTable.PROTOCOL,
                            "resolution",
                            BusinessValues.required(input.payload(), "resolutionId"),
                            true);
            var collection =
                    documents.require(
                            who,
                            DocumentTable.PROTOCOL,
                            "collection",
                            BusinessValues.required(input.payload(), "collectionId"),
                            true);
            if (!resolution.naturalKey().startsWith(protocol.id() + ":")
                    || !collection.naturalKey().startsWith(protocol.id() + ":"))
                throw new BusinessFault("PROTOCOL_INVALID", "解析与采集规则必须属于所选协议版本");
            dispatched.put("protocolSnapshot", documents.view(protocol));
            dispatched.put("resolutionSnapshot", documents.view(resolution));
            dispatched.put("collectionSnapshot", documents.view(collection));
        }
        String payload = documents.encode(dispatched);
        if (payload.length() > 65536) throw new BusinessFault("COMMAND_INVALID", "指令载荷不能超过64KB");
        List<Map<String, Object>> result = new ArrayList<>();
        for (String vehicle : targets) {
            fleet.lockForReference(who, vehicle);
            var terminals =
                    bindings.activeBindings(who.tenantId(), who.deptId(), vehicle, Instant.now());
            if (terminals.isEmpty() && requireTerminal)
                throw new BusinessFault("COMMAND_TARGET_MISSING", "车辆未绑定终端，不能下发");
            var vehiclePayload = new LinkedHashMap<>(dispatched);
            vehiclePayload.put("terminalSnapshot", terminals);
            payload = documents.encode(vehiclePayload);
            String id = UUID.randomUUID().toString();
            mapper.insert(
                    id,
                    who.tenantId(),
                    who.deptId(),
                    who.userId(),
                    vehicle,
                    input.requestKey(),
                    input.type(),
                    payload);
            if (terminals.isEmpty())
                mapper.transition(
                        who.tenantId(), who.deptId(), id, 0, "FAILED", "UNKNOWN", "通知未发送：车辆未绑定终端");
            var command = mapper.find(who.tenantId(), who.deptId(), id, false);
            result.add(view(command));
            logs.append(
                    who, "COMMAND", id, String.valueOf(command.get("send_state")), view(command));
        }
        return result;
    }

    /** 网关领取少量命令，每次最多50条，领取令牌只返回集成权限端点。 */
    public List<Map<String, Object>> claim(RequestIdentity who, int limit) {
        if (limit < 1 || limit > 50) throw new BusinessFault("BATCH_SIZE_INVALID", "每次领取1至50条");
        var rows = mapper.claimable(who.tenantId(), who.deptId(), limit);
        rows.stream()
                .map(row -> String.valueOf(row.get("vehicle_id")))
                .distinct()
                .sorted()
                .forEach(vehicle -> fleet.lockForReference(who, vehicle));
        for (var row : rows) {
            var payload = documents.decode(String.valueOf(row.get("payload_json")));
            var current =
                    bindings.activeBindings(
                            who.tenantId(),
                            who.deptId(),
                            String.valueOf(row.get("vehicle_id")),
                            Instant.now());
            if (!targetKeys(payload.get("terminalSnapshot")).equals(targetKeys(current))) {
                update(
                        who,
                        String.valueOf(row.get("id")),
                        ((Number) row.get("version")).longValue(),
                        "FAILED",
                        "UNKNOWN",
                        "设备绑定或协议已变化，请重新确认下发");
                row.put("skip", true);
                continue;
            }
            String token = UUID.randomUUID().toString();
            mapper.claim(
                    who.tenantId(),
                    who.deptId(),
                    String.valueOf(row.get("id")),
                    token,
                    Instant.now().plusSeconds(120));
            row.put("leaseToken", token);
            row.put("version", ((Number) row.get("version")).longValue() + 1);
            row.remove("tenant_id");
            row.remove("dept_id");
            row.remove("lease_token");
        }
        return rows.stream().filter(row -> !Boolean.TRUE.equals(row.get("skip"))).toList();
    }

    /** 仅持有正确租约的网关可提交回执；迟到ACK不覆盖已经明确的执行终态。 */
    public Map<String, Object> receipt(RequestIdentity who, String id, CommandReceiptBo input) {
        var row = require(who, id, true);
        if (!Objects.equals(row.get("lease_token"), input.leaseToken()))
            throw new BusinessFault("COMMAND_LEASE_CONFLICT", "指令领取令牌不匹配");
        String send = String.valueOf(row.get("send_state")),
                execution = String.valueOf(row.get("execution_state"));
        String target = input.state();
        if (target.equals(execution) || target.equals(send)) return view(row);
        if (target.equals("SENT") && send.equals("DISPATCHING")) send = "SENT";
        else if (target.equals("FAILED") && send.equals("DISPATCHING")) send = "FAILED";
        else if (send.equals("SENT")
                && Set.of("ACKNOWLEDGED", "SUCCEEDED", "REJECTED").contains(target)) {
            if (Set.of("SUCCEEDED", "REJECTED").contains(execution)) {
                if (target.equals("ACKNOWLEDGED")) return view(row);
                throw new BusinessFault("COMMAND_TRANSITION_INVALID", "执行结果已确定，不能覆盖相反结果");
            }
            execution = target;
        } else throw new BusinessFault("COMMAND_TRANSITION_INVALID", "当前状态不能接受此回执");
        update(who, id, input.expectedVersion(), send, execution, input.detail());
        return view(require(who, id, false));
    }

    /** 只有尚未被网关领取的命令可以取消；取消不会假装终端撤销了已发送指令。 */
    public void cancel(RequestIdentity who, String id, long version) {
        var row = require(who, id, true);
        if (!row.get("send_state").equals("QUEUED"))
            throw new BusinessFault("COMMAND_TRANSITION_INVALID", "仅未领取指令可以取消");
        update(who, id, version, "CANCELLED", "UNKNOWN", "用户取消");
    }

    /** 指令日志和消息列表共享真实队列状态，消息只查询MESSAGE类型。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, String type, BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        var rows =
                mapper
                        .query(
                                who.tenantId(),
                                who.deptId(),
                                type,
                                window.from(),
                                window.to(),
                                query.pageSize(),
                                query.offset())
                        .stream()
                        .map(this::view)
                        .toList();
        return new BusinessPageVo(
                rows,
                mapper.count(who.tenantId(), who.deptId(), type, window.from(), window.to()),
                query.page(),
                query.pageSize());
    }

    /** 绑定ID、终端号和协议组成设备快照，配置变更后不能误发给其他设备。 */
    private List<String> targetKeys(Object input) {
        if (!(input instanceof List<?> values)) return List.of();
        return values.stream()
                .map(
                        value -> {
                            var row = (Map<?, ?>) value;
                            return row.get("terminal_id")
                                    + "|"
                                    + row.get("terminal_no")
                                    + "|"
                                    + row.get("protocol_type");
                        })
                .sorted()
                .toList();
    }

    /** 检查资源范围，令牌和状态不从客户端的普通表单读取。 */
    private Map<String, Object> require(RequestIdentity who, String id, boolean lock) {
        var row = mapper.find(who.tenantId(), who.deptId(), id, lock);
        if (row == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "指令不存在或不可访问");
        return row;
    }

    /** CAS状态与操作日志同事务写入。 */
    private void update(
            RequestIdentity who,
            String id,
            long version,
            String send,
            String execution,
            String detail) {
        if (mapper.transition(who.tenantId(), who.deptId(), id, version, send, execution, detail)
                != 1) throw new BusinessFault("COMMAND_VERSION_CONFLICT", "指令已更新，请刷新");
        logs.append(
                who,
                "COMMAND",
                id,
                send + "/" + execution,
                Map.of("结果", execution, "详情", detail == null ? "" : detail));
    }

    /** 白名单输出剥离网关令牌及内部范围字段。 */
    private Map<String, Object> view(Map<String, Object> row) {
        var value = new LinkedHashMap<String, Object>();
        value.put("_id", row.get("id"));
        value.put("_version", row.get("version"));
        value.put("vehicleId", row.get("vehicle_id"));
        value.put("操作内容", row.get("command_type"));
        value.put("发送状态", row.get("send_state"));
        value.put("结果", row.get("execution_state"));
        value.put("状态", row.get("send_state") + "/" + row.get("execution_state"));
        value.put("创建人", row.get("user_id"));
        value.put("创建时间", row.get("created_at"));
        value.put("发送时间", row.get("created_at"));
        value.put(
                "消息内容",
                documents
                        .decode(String.valueOf(row.get("payload_json")))
                        .getOrDefault("content", ""));
        value.put("发送方式", "平台");
        return value;
    }
}
