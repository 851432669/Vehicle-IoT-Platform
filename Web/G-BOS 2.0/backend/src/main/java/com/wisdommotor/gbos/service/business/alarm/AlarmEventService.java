package com.wisdommotor.gbos.service.business.alarm;

import com.wisdommotor.gbos.domain.business.alarm.bo.AlarmEventBo;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.FaultCodeCatalog;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmEventMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;

/** 完整报警/故障入口与查询，处置动作复用原AlarmService的状态机。 */
@Service
public class AlarmEventService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private final AlarmEventMapper mapper;
    private final FleetService fleet;
    private final AssetManagementService assets;
    private final com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper policies;
    private final BusinessDocuments documents;
    private final ObjectProvider<FleetMapper> fleetMapperProvider;
    private final ObjectProvider<OriginalHistoryService> originalHistoryProvider;
    private final boolean originalHistoryEnabled;

    /** 兼容单元构造器（无原平台历史注入）。 */
    public AlarmEventService(
            AlarmEventMapper mapper,
            FleetService fleet,
            AssetManagementService assets,
            com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper policies,
            BusinessDocuments documents) {
        this(mapper, fleet, assets, policies, documents, null, null, null);
    }

    /** 事件接入和车辆引用在同一事务内完成。 */
    @Autowired
    public AlarmEventService(
            AlarmEventMapper mapper,
            FleetService fleet,
            AssetManagementService assets,
            com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper policies,
            BusinessDocuments documents,
            ObjectProvider<FleetMapper> fleetMapperProvider,
            ObjectProvider<OriginalHistoryService> originalHistoryProvider,
            Environment environment) {
        this.mapper = mapper;
        this.fleet = fleet;
        this.assets = assets;
        this.policies = policies;
        this.documents = documents;
        this.fleetMapperProvider = fleetMapperProvider;
        this.originalHistoryProvider = originalHistoryProvider;
        this.originalHistoryEnabled =
                environment != null
                        && Boolean.parseBoolean(
                                environment.getProperty("gbos.original-history.enabled", "false"));
    }

    private OriginalHistoryService originalHistory() {
        return originalHistoryEnabled && originalHistoryProvider != null
                ? originalHistoryProvider.getIfAvailable()
                : null;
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

    /** 表格包含原版全部报警显示字段，持续时长按事件时刻计算；已绑定的原平台实车数据一并纳入检索。 */
    public BusinessPageVo query(RequestIdentity who, BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        String organization = assets.organizationName(who);
        var original = originalHistory();
        var originalRows = original == null
                ? List.<Map<String, Object>>of()
                : loadOriginalEvents(who, original, query, window, organization);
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
        List<Map<String, Object>> rows;
        long total;
        if (originalRows.isEmpty()) {
            rows =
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
            total = mapper.count(
                    who.tenantId(), who.deptId(), query.filters(), window.from(), window.to());
        } else {
            var nativeRows =
                    mapper
                            .query(
                                    who.tenantId(),
                                    who.deptId(),
                                    query.filters(),
                                    window.from(),
                                    window.to(),
                                    20000,
                                    0)
                            .stream()
                            .map(value -> view(value, organization))
                            .toList();
            for (var extra : originalRows) {
                types.merge(
                        String.valueOf(extra.getOrDefault("faultOnly".equals(query.value("faultOnly")) || "true".equals(query.value("faultOnly")) ? "故障类型" : "报警类型", "未知类型")),
                        1L,
                        Long::sum);
                levels.merge(
                        String.valueOf(extra.getOrDefault("报警等级", extra.getOrDefault("故障等级", "未知等级"))),
                        1L,
                        Long::sum);
            }
            var combined = new ArrayList<Map<String, Object>>(nativeRows.size() + originalRows.size());
            combined.addAll(nativeRows);
            combined.addAll(originalRows);
            combined.sort(Comparator.comparing((Map<String, Object> r) -> Objects.toString(r.getOrDefault("开始时间", r.get("报警开始时间")), "")).reversed());
            total = combined.size();
            int start = (int) Math.min(query.offset(), total);
            int end = Math.min(start + query.pageSize(), combined.size());
            rows = combined.subList(start, end);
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
                total,
                query.page(),
                query.pageSize(),
                summary);
    }

    private static final Pattern ORIGINAL_EVENT_ID = Pattern.compile(
            "^orig-(fault|alarm)(?:\\|([^|]+)\\|(\\d{4}-\\d{2}-\\d{2})\\|(\\d+)|-(.+)-(\\d{4}-\\d{2}-\\d{2})-(\\d+))$");

    private record ParsedOriginalEventId(String reportKind, String vehicleId, LocalDate date, int ordinal, String canonicalId) {}

    private static ParsedOriginalEventId parseOriginalEventId(String id) {
        if (id == null || id.isBlank()) return null;
        var m = ORIGINAL_EVENT_ID.matcher(id.trim());
        if (!m.matches()) return null;
        String kindPrefix = m.group(1);
        String vehicleId = m.group(2) != null ? m.group(2) : m.group(5);
        String dateText = m.group(3) != null ? m.group(3) : m.group(6);
        String ordText = m.group(4) != null ? m.group(4) : m.group(7);
        try {
            return new ParsedOriginalEventId(
                    "fault".equals(kindPrefix) ? "fault" : "source-alarm-events",
                    vehicleId,
                    LocalDate.parse(dateText),
                    Integer.parseInt(ordText),
                    "orig-" + kindPrefix + "|" + vehicleId + "|" + dateText + "|" + ordText);
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    /** 读取单条报警的真实触发时刻和车辆信息，同时兼容原平台归档 fault/alarm 事件标识。 */
    public Map<String, Object> detail(RequestIdentity who, String id) {
        var parsed = parseOriginalEventId(id);
        if (parsed != null) {
            OriginalHistoryService original = originalHistory();
            if (original != null) {
                var item = original.factRow(who, parsed.reportKind(), parsed.vehicleId(), parsed.date(), parsed.ordinal());
                if (item != null) {
                    FleetMapper fm = fleetMapperProvider == null ? null : fleetMapperProvider.getIfAvailable();
                    com.wisdommotor.gbos.domain.business.fleet.Vehicle veh = fm == null ? null : fm.search(who.tenantId(), who.deptId(), "", "", 5001, 0).stream()
                            .filter(v -> parsed.vehicleId().equals(v.id()))
                            .findFirst()
                            .orElse(null);
                    String organization = assets.organizationName(who);
                    return "fault".equals(parsed.reportKind())
                            ? faultRowView(item, parsed.canonicalId(), veh, organization)
                            : sourceAlarmRowView(item, parsed.canonicalId(), veh, organization);
                }
            }
            throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "找不到有权查看的报警事件");
        }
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
        long durationSeconds = Duration.between(started, ended).toSeconds();
        String handleMethod =
                switch (Objects.toString(value.get("handling_method"), "")) {
                    case "MANUAL" -> "人工处理";
                    case "AUTOMATIC" -> "自动处理";
                    default -> Objects.toString(value.get("handling_method"), "");
                };
        row.put("_id", value.get("id"));
        row.put("_version", value.get("version"));
        row.put("vehicleId", value.get("vehicle_id"));
        row.put("车辆", value.get("plate_no"));
        row.put("平台显示名称", value.get("plate_no"));
        row.put("组织名称", organization);
        row.put("所属组织", organization);
        row.put("能源类型", value.get("energy_type"));
        row.put("报警类型", value.get("event_type"));
        row.put("报警等级", value.get("event_level"));
        row.put("故障等级", value.get("event_level"));
        row.put("车速(km/h)", value.get("speed"));
        String faultCode = Objects.toString(value.get("fault_code"), "");
        String desc = FaultCodeCatalog.resolveDescription(faultCode, Objects.toString(value.get("description"), ""));
        row.put("报警描述", desc);
        row.put("报警来源", value.get("source"));
        row.put("风险级别", value.get("risk"));
        row.put("报警开始时间", started);
        row.put("开始时间", started);
        row.put("结束时间", value.get("ended_at"));
        row.put("报警结束时间", value.get("ended_at"));
        row.put("持续时长", durationSeconds);
        row.put("持续时长(秒)", durationSeconds);
        row.put("持续时间(秒)", durationSeconds);
        row.put("经度", null);
        row.put("纬度", null);
        row.put("发生地点", "");
        row.put("处理状态", value.get("handle_state"));
        row.put("处理方式", handleMethod);
        row.put("处理内容", "");
        row.put("处理人", "");
        row.put("处理时间", null);
        row.put("故障类型", value.get("event_type"));
        row.put("故障描述", desc);
        row.put("故障码", value.get("fault_code"));
        row.put("原始故障码", value.get("fault_code"));
        String decCode = FaultCodeCatalog.decimalCode(faultCode);
        if (!decCode.isEmpty()) row.put("十进制故障码", decCode);
        return row;
    }

    private List<Map<String, Object>> loadOriginalEvents(
            RequestIdentity who,
            OriginalHistoryService original,
            BusinessQueryBo query,
            QueryWindow window,
            String organization) {
        FleetMapper fm = fleetMapperProvider == null ? null : fleetMapperProvider.getIfAvailable();
        if (fm == null) return List.of();
        var vehicles = fm.search(who.tenantId(), who.deptId(), "", "", 5001, 0);
        if (vehicles.isEmpty()) return List.of();
        String requestedVid = query.value("vehicleId");
        var vehicleMap = new LinkedHashMap<String, com.wisdommotor.gbos.domain.business.fleet.Vehicle>();
        for (var v : vehicles) {
            if (requestedVid.isEmpty() || requestedVid.equals(v.id())) vehicleMap.put(v.id(), v);
        }
        if (vehicleMap.isEmpty()) return List.of();
        List<String> targetIds = List.copyOf(vehicleMap.keySet());
        boolean faultOnly = "true".equals(query.value("faultOnly"));
        if (faultOnly) {
            String fType = query.value("故障类型");
            if (fType.isEmpty()) fType = query.value("报警类型");
            String fLevel = query.value("故障等级");
            if (fLevel.isEmpty()) fLevel = query.value("报警等级");
            String fCode = query.value("faultCode");
            String minDurStr = query.value("持续时长 >=");
            BigDecimal minDur = minDurStr.isBlank() ? null : new BigDecimal(minDurStr);
            String orgFilter = query.value("组织名称");
            var rows = new ArrayList<Map<String, Object>>();
            for (var item : original.dailyFactsBatch(who, List.of("fault"), targetIds, window)) {
                var v = item.values();
                var veh = vehicleMap.get(item.vehicleId());
                String dept = Objects.toString(v.get("deptName"), organization);
                String type = Objects.toString(v.get("faultType"), "");
                String level = Objects.toString(v.get("faultLevel"), "");
                String code = Objects.toString(v.get("faultCode"), "");
                String energy = Objects.toString(v.get("energyType"), "");
                if ("1".equals(energy) && veh != null && !veh.energyType().isBlank()) energy = veh.energyType();
                else if ("1".equals(energy)) energy = "纯电动";
                if (!orgFilter.isEmpty() && !dept.contains(orgFilter)) continue;
                if (!fType.isEmpty() && !type.contains(fType.replace("故障", "")) && !type.contains(fType)) continue;
                if (!fLevel.isEmpty() && !levelMatches(level, fLevel)) continue;
                if (!fCode.isEmpty() && !FaultCodeCatalog.matches(code, fCode)) continue;
                Object durObj = v.get("duration");
                if (minDur != null) {
                    if (durObj == null) continue;
                    try {
                        if (new BigDecimal(durObj.toString()).compareTo(minDur) < 0) continue;
                    } catch (NumberFormatException ignored) {
                        continue;
                    }
                }
                rows.add(faultRowView(
                        item,
                        "orig-fault|" + item.vehicleId() + "|" + item.date() + "|" + item.ordinal(),
                        veh,
                        organization));
            }
            return rows;
        }
        LocalDate fromDate = window.from().atZone(ZONE).toLocalDate();
        LocalDate toDate = window.to().minusNanos(1).atZone(ZONE).toLocalDate();
        String typeFilter = query.value("报警类型");
        String levelFilter = query.value("报警等级");
        String handleFilter = query.value("处理状态");
        String sourceFilter = query.value("报警来源");
        String methodFilter = query.value("处理方式");
        String minDurStr = query.value("持续时长 >=");
        long minSeconds = minDurStr.isBlank() ? 0 : Long.parseLong(minDurStr.split("\\.")[0]);
        var rows = new ArrayList<Map<String, Object>>();
        for (var item : original.sourceFacts(who, "source-alarm-events", targetIds, fromDate, toDate)) {
            var v = item.values();
            var veh = vehicleMap.get(item.vehicleId());
            Instant started = parseBeijingTimestamp(Objects.toString(v.get("报警开始时间"), ""));
            if (started != null && (started.isBefore(window.from()) || !started.isBefore(window.to()))) continue;
            String type = Objects.toString(v.get("报警类型"), "");
            String level = Objects.toString(v.get("报警等级"), "");
            String handle = Objects.toString(v.get("处理状态"), "");
            String src = Objects.toString(v.get("报警来源"), "");
            String method = Objects.toString(v.get("处理方式"), "");
            if (!typeFilter.isEmpty() && !type.contains(typeFilter)) continue;
            if (!levelFilter.isEmpty() && !levelMatches(level, levelFilter)) continue;
            if (!handleFilter.isEmpty() && !handleFilter.equals(handle)) continue;
            if (!sourceFilter.isEmpty() && !sourceFilter.equals(src)) continue;
            if (!methodFilter.isEmpty() && !methodFilter.equals(method)) continue;
            long durSec = parseDurationSeconds(Objects.toString(v.get("持续时长"), ""));
            if (minSeconds > 0 && durSec < minSeconds) continue;
            rows.add(sourceAlarmRowView(
                    item,
                    "orig-alarm|" + item.vehicleId() + "|" + item.date() + "|" + item.ordinal(),
                    veh,
                    organization));
        }
        return rows;
    }

    private static Map<String, Object> faultRowView(
            OriginalHistoryService.KindDaily item,
            String id,
            com.wisdommotor.gbos.domain.business.fleet.Vehicle veh,
            String organization) {
        var v = item.values();
        String dept = Objects.toString(v.get("deptName"), organization);
        String type = Objects.toString(v.get("faultType"), "");
        String level = Objects.toString(v.get("faultLevel"), "");
        String code = Objects.toString(v.get("faultCode"), "");
        String energy = Objects.toString(v.get("energyType"), "");
        if ("1".equals(energy) && veh != null && !veh.energyType().isBlank()) energy = veh.energyType();
        else if ("1".equals(energy)) energy = "纯电动";
        Object durObj = v.get("duration");
        var row = new LinkedHashMap<String, Object>();
        row.put("_id", id);
        row.put("vehicleId", item.vehicleId());
        row.put("车辆", v.getOrDefault("vehicleNo", veh == null ? "" : veh.plateNo()));
        row.put("平台显示名称", v.getOrDefault("showName", row.get("车辆")));
        String terminal = Objects.toString(v.get("terminalId"), "");
        if (!terminal.isBlank()) row.put("终端号", terminal);
        row.put("所属组织", dept);
        row.put("组织名称", dept);
        row.put("能源类型", energy);
        row.put("故障类型", type);
        row.put("报警类型", type);
        String resolvedDesc = FaultCodeCatalog.resolveDescription(code, Objects.toString(v.get("faultName"), ""));
        var dictEntry = FaultCodeCatalog.lookup(code);
        if (level.isBlank() && dictEntry != null) level = dictEntry.level();
        row.put("故障等级", level);
        row.put("报警等级", level);
        row.put("故障描述", resolvedDesc);
        row.put("报警描述", resolvedDesc);
        row.put("故障码", code);
        row.put("原始故障码", code);
        String decCode = FaultCodeCatalog.decimalCode(code);
        if (!decCode.isEmpty()) row.put("十进制故障码", decCode);
        Instant started = parseBeijingTimestamp(Objects.toString(v.get("fromTime"), ""));
        Instant ended = parseBeijingTimestamp(Objects.toString(v.get("toTime"), ""));
        row.put("开始时间", started != null ? started : v.get("fromTime"));
        row.put("报警开始时间", row.get("开始时间"));
        row.put("结束时间", ended != null ? ended : v.get("toTime"));
        row.put("持续时间(秒)", durObj);
        row.put("持续时长(秒)", durObj);
        row.put("持续时长", durObj);
        row.put("处理状态", "历史归档");
        row.put("source", "ORIGINAL_GBOS");
        return row;
    }

    private static Map<String, Object> sourceAlarmRowView(
            OriginalHistoryService.KindDaily item,
            String id,
            com.wisdommotor.gbos.domain.business.fleet.Vehicle veh,
            String organization) {
        var v = item.values();
        Instant started = parseBeijingTimestamp(Objects.toString(v.get("报警开始时间"), ""));
        long durSec = parseDurationSeconds(Objects.toString(v.get("持续时长"), ""));
        var row = new LinkedHashMap<String, Object>(v);
        row.put("_id", id);
        row.put("vehicleId", item.vehicleId());
        String org = Objects.toString(v.get("组织名称"), organization);
        row.putIfAbsent("车辆", veh == null ? "" : veh.plateNo());
        row.put("所属组织", org);
        row.put("组织名称", org);
        row.put("持续时长(秒)", durSec);
        row.put("持续时间(秒)", durSec);
        row.putIfAbsent("车速(km/h)", v.get("车速"));
        row.put("开始时间", started != null ? started : v.get("报警开始时间"));
        row.put("报警开始时间", row.get("开始时间"));
        Instant ended = parseBeijingTimestamp(Objects.toString(v.get("报警结束时间"), ""));
        row.put("结束时间", ended != null ? ended : v.get("报警结束时间"));
        row.put("报警结束时间", row.get("结束时间"));
        row.put("source", "ORIGINAL_GBOS");
        return row;
    }

    private static boolean levelMatches(String actual, String criterion) {
        if (actual.equals(criterion) || actual.contains(criterion)) return true;
        return switch (criterion) {
            case "0", "零级" -> actual.equals("0") || actual.contains("零");
            case "1", "一级" -> actual.equals("1") || actual.contains("一");
            case "2", "二级" -> actual.equals("2") || actual.contains("二");
            case "3", "三级" -> actual.equals("3") || actual.contains("三");
            default -> false;
        };
    }

    private static Instant parseBeijingTimestamp(String text) {
        if (text == null || text.isBlank()) return null;
        try {
            return LocalDateTime.parse(text.trim().replace(' ', 'T')).atZone(ZONE).toInstant();
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private static long parseDurationSeconds(String text) {
        if (text == null || text.isBlank()) return 0L;
        String trimmed = text.trim();
        if (trimmed.matches("^\\d+$")) return Long.parseLong(trimmed);
        String[] parts = trimmed.split(":");
        if (parts.length == 3) {
            try {
                return Long.parseLong(parts[0]) * 3600 + Long.parseLong(parts[1]) * 60 + Long.parseLong(parts[2]);
            } catch (NumberFormatException ignored) {
                return 0L;
            }
        }
        return 0L;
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
