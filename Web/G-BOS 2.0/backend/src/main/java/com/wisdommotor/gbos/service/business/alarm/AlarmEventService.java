package com.wisdommotor.gbos.service.business.alarm;

import com.wisdommotor.gbos.domain.business.alarm.bo.AlarmEventBo;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmEventMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

/** 完整报警/故障入口与查询，处置动作复用原AlarmService的状态机。 */
@Service
public class AlarmEventService {
    private final AlarmEventMapper mapper;
    private final FleetService fleet;
    private final AssetManagementService assets;
    private final com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper policies;
    private final BusinessDocuments documents;

    /** 事件接入和车辆引用在同一事务内完成。 */
    public AlarmEventService(
            AlarmEventMapper mapper,
            FleetService fleet,
            AssetManagementService assets,
            com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper policies,
            BusinessDocuments documents) {
        this.mapper = mapper;
        this.fleet = fleet;
        this.assets = assets;
        this.policies = policies;
        this.documents = documents;
    }

    /** 外部重传幂等；结束时间不能早于开始时间。 */
    @Transactional
    public String ingest(RequestIdentity who, AlarmEventBo input) {
        fleet.lockForReference(who, input.vehicleId());
        if (input.endedAt() != null && input.endedAt().isBefore(input.startedAt()))
            throw new BusinessFault("DATE_INVALID", "报警恢复时间不能早于发生时间");
        String id =
                mapper.eventId(who.tenantId(), who.deptId(), input.vehicleId(), input.eventKey());
        if (id != null) {
            if (input.endedAt() != null)
                mapper.recover(who.tenantId(), who.deptId(), id, input.endedAt());
            return id;
        }
        id = UUID.randomUUID().toString();
        // 只为新事件快照等级，后续修改配置不重写历史或重复接入的事件。
        var policy =
                policies.byNaturalKey(
                        DocumentTable.ALARM_RULE,
                        who.tenantId(),
                        who.deptId(),
                        input.faultCode() == null || input.faultCode().isBlank()
                                ? "alarm"
                                : "fault",
                        input.type());
        if (policy != null) {
            String grade = String.valueOf(documents.decode(policy.valuesJson()).get("报警等级"));
            int level = List.of("零级", "一级", "二级", "三级").indexOf(grade);
            input =
                    new AlarmEventBo(
                            input.eventKey(),
                            input.vehicleId(),
                            input.startedAt(),
                            input.endedAt(),
                            input.type(),
                            level,
                            input.speed(),
                            input.description(),
                            input.source(),
                            input.risk(),
                            input.faultCode());
        }
        mapper.insert(who.tenantId(), who.deptId(), id, input);
        return id;
    }

    /** 表格包含原版全部报警显示字段，持续时长按事件时刻计算。 */
    public BusinessPageVo query(RequestIdentity who, BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        String organization = assets.organizationName(who);
        var rows =
                mapper
                        .query(
                                who.tenantId(),
                                who.deptId(),
                                query.filters(),
                                window.from(),
                                window.to(),
                                query.pageSize(),
                                query.offset())
                        .stream()
                        .map(value -> view(value, organization))
                        .toList();
        var distribution =
                mapper.distribution(
                        who.tenantId(), who.deptId(), query.filters(), window.from(), window.to());
        Map<String, Long> types = new TreeMap<>(), levels = new TreeMap<>();
        for (var group : distribution) {
            long count = ((Number) group.get("event_count")).longValue();
            types.merge(String.valueOf(group.getOrDefault("event_type", "未知类型")), count, Long::sum);
            levels.merge(
                    String.valueOf(group.getOrDefault("event_level", "未知等级")), count, Long::sum);
        }
        var summary = new LinkedHashMap<String, Object>();
        summary.put("types", series(types));
        summary.put("levels", series(levels));
        if ("true".equals(query.value("includeRepeatGroups"))) {
            summary.put("repeatGroups", mapper.repeatedFaults(who.tenantId(), who.deptId(), query.filters(), window.from(), window.to())
                    .stream().map(row -> Map.of(
                            "vehicleId", row.get("vehicle_id"),
                            "plateNo", java.util.Objects.toString(row.get("plate_no"), ""),
                            "faultCode", row.get("fault_code"),
                            "occurrences", row.get("occurrences"),
                            "latestAt", ((java.sql.Timestamp) row.get("latest_at")).toInstant())).toList());
        }
        return new BusinessPageVo(
                rows,
                mapper.count(
                        who.tenantId(), who.deptId(), query.filters(), window.from(), window.to()),
                query.page(),
                query.pageSize(),
                summary);
    }

    /** 读取单条报警的真实触发时刻和车辆信息。 */
    public Map<String, Object> detail(RequestIdentity who, String id) {
        var row = mapper.detail(who.tenantId(), who.deptId(), id);
        if (row == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "找不到有权查看的报警事件");
        return view(row, assets.organizationName(who));
    }

    /** 报表一次读取有界事件集，避免每页反复执行总数和分布聚合。 */
    public List<Map<String, Object>> facts(RequestIdentity who, BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        String organization = assets.organizationName(who);
        var rows =
                mapper.query(
                        who.tenantId(),
                        who.deptId(),
                        query.filters(),
                        window.from(),
                        window.to(),
                        20001,
                        0);
        if (rows.size() > 20000)
            throw new BusinessFault("QUERY_TOO_LARGE", "报警计算超过20000条，请缩小时间或车辆范围");
        return rows.stream().map(value -> view(value, organization)).toList();
    }

    /** 完整事件显示列只有一处投影，列表和报表不各自猜测字段含义。 */
    private Map<String, Object> view(Map<String, Object> value, String organization) {

        var row = new LinkedHashMap<String, Object>();
        Instant started = ((java.sql.Timestamp) value.get("started_at")).toInstant();
        Instant ended =
                value.get("ended_at") == null
                        ? Instant.now()
                        : ((java.sql.Timestamp) value.get("ended_at")).toInstant();
        row.put("_id", value.get("id"));
        row.put("_version", value.get("version"));
        row.put("vehicleId", value.get("vehicle_id"));
        row.put("车辆", value.get("plate_no"));
        row.put("组织名称", organization);
        row.put("报警类型", value.get("event_type"));
        row.put("报警等级", value.get("event_level"));
        row.put("车速(km/h)", value.get("speed"));
        row.put("报警描述", value.get("description"));
        row.put("报警来源", value.get("source"));
        row.put("风险级别", value.get("risk"));
        row.put("报警开始时间", started);
        row.put("开始时间", started);
        row.put("结束时间", value.get("ended_at"));
        row.put("持续时长", Duration.between(started, ended).toSeconds());
        row.put("持续时长(秒)", Duration.between(started, ended).toSeconds());
        row.put("处理状态", value.get("handle_state"));
        row.put("故障类型", value.get("event_type"));
        row.put("故障描述", value.get("description"));
        row.put("原始故障码", value.get("fault_code"));
        return row;
    }

    /** 将分布字典转换为图表稳定的label/value结构。 */
    private List<Map<String, Object>> series(Map<String, Long> values) {
        return values.entrySet().stream()
                .map(
                        value ->
                                Map.<String, Object>of(
                                        "label", value.getKey(), "value", value.getValue()))
                .toList();
    }
}
