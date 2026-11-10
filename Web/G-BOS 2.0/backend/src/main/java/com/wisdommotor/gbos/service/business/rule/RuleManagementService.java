package com.wisdommotor.gbos.service.business.rule;

import com.wisdommotor.gbos.domain.business.document.BusinessDocument;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordDeleteBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.maintenance.ReminderCalculator;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

/** 车辆里程方案、提醒阈值、报警和平台规则：保存可执行语义与车辆分配，不仅存按钮状态。 */
@Service
@Transactional
public class RuleManagementService {
    private final BusinessDocuments documents;
    private final FleetService fleet;
    private final AssetManagementService assets;
    private final com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper mapper;
    private final com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper assetRead;
    private final com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper telemetry;
    private final ReminderCalculator calculator;

    /** 资产服务提供统一授权，快照组件提供CAS持久化。 */
    public RuleManagementService(
            BusinessDocuments documents,
            FleetService fleet,
            AssetManagementService assets,
            com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper mapper,
            com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper assetRead,
            com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper telemetry,
            ReminderCalculator calculator) {
        this.documents = documents;
        this.fleet = fleet;
        this.assets = assets;
        this.mapper = mapper;
        this.assetRead = assetRead;
        this.telemetry = telemetry;
        this.calculator = calculator;
    }

    /** 查询规则或按车辆列出可编辑设置，未配置车辆明确返回空设置。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(
            RequestIdentity who, String resource, String kind, BusinessQueryBo query) {
        DocumentTable table = table(resource);
        if (resource.equals("vehicle") || resource.equals("reminder")) {
            var vehicles = assets.query(who, "vehicles", query);
            Map<String, BusinessDocument> settings = new HashMap<>();
            for (var setting :
                    mapper.byIds(
                            table,
                            who.tenantId(),
                            who.deptId(),
                            kind,
                            vehicles.rows().stream()
                                    .map(row -> String.valueOf(row.get("_id")))
                                    .toList())) settings.put(setting.id(), setting);
            List<Map<String, Object>> rows = new ArrayList<>();
            for (var vehicle : vehicles.rows()) {
                var row = new LinkedHashMap<String, Object>(vehicle);
                String vehicleId = String.valueOf(vehicle.get("_id"));
                row.put("vehicleId", vehicleId);
                row.put("_version", 0L);
                var existing = settings.get(vehicleId);
                if (existing != null) row.putAll(documents.view(existing));
                rows.add(row);
            }
            return new BusinessPageVo(rows, vehicles.total(), query.page(), query.pageSize());
        }
        var filters = new LinkedHashMap<>(query.filters());
        if (filters.containsKey("规则状态")) filters.put("状态", filters.remove("规则状态"));
        if (resource.equals("platform") && filters.containsKey("vehicleId"))
            filters.put("vehicleIds", "\"" + filters.remove("vehicleId") + "\"");
        return documents.search(
                who, table, kind, new BusinessQueryBo(query.page(), query.pageSize(), filters));
    }

    /** 规则编辑从完整快照回显车辆分配和有效时段，避免列表字段覆盖未显示配置。 */
    @Transactional(readOnly = true)
    public Map<String, Object> detail(
            RequestIdentity who, String resource, String kind, String id) {
        return documents.view(documents.require(who, table(resource), kind, id, false));
    }

    /** 规则CSV导入保持原子性，关联车辆先全局排序加锁避免批次间锁顺序反转。 */
    public List<Map<String, Object>> importRows(
            RequestIdentity who, String resource, String kind, List<RecordChangeBo> rows) {
        if (rows.isEmpty() || rows.size() > 500)
            throw new BusinessFault("IMPORT_SIZE_INVALID", "每次导入1至500条规则");
        rows.stream()
                .flatMap(row -> vehicleIds(row.values().get("vehicleIds")).stream())
                .distinct()
                .sorted()
                .forEach(vehicle -> fleet.lockForReference(who, vehicle));
        return rows.stream().map(row -> save(who, resource, kind, null, row)).toList();
    }

    /** 多选删除一次事务执行，任意版本冲突会回滚全部操作。 */
    public void deleteRows(
            RequestIdentity who, String resource, String kind, List<RecordDeleteBo> rows) {
        if (rows.isEmpty() || rows.size() > 200)
            throw new BusinessFault("BATCH_SIZE_INVALID", "每批删除1至200条");
        rows.stream()
                .sorted(Comparator.comparing(RecordDeleteBo::id))
                .forEach(row -> delete(who, resource, kind, row.id(), row.expectedVersion()));
    }

    /** 校验并保存设置，里程阈值和日期周期有明确业务含义。 */
    public Map<String, Object> save(
            RequestIdentity who, String resource, String kind, String id, RecordChangeBo input) {
        Map<String, Object> values;
        String vehicle = null, natural = null;
        if (resource.equals("reminder")) {
            values =
                    documents.fields(
                            input.values(),
                            "vehicleId",
                            "维保初始里程(km)",
                            "维保初始日期",
                            "维保间隔里程(km)",
                            "维保间隔天数",
                            "年检提醒提前天数",
                            "保险提醒提前天数",
                            "维保提醒提前天数",
                            "维保提醒提前里程(km)");
            vehicle = required(values, "vehicleId");
            fleet.lockForReference(who, vehicle);
            for (String field : values.keySet())
                if (!field.equals("vehicleId") && !field.endsWith("日期")) {
                    var value = nonNegative(values, field);
                    if (field.endsWith("天数")) value.intValueExact();
                }
            if (decimal(values, "维保间隔里程(km)").signum() == 0
                    && decimal(values, "维保间隔天数").signum() == 0)
                throw new BusinessFault("REMINDER_THRESHOLD_INVALID", "维保间隔里程或天数至少设置一项");
            date(values, "维保初始日期");
        } else if (resource.equals("vehicle")) {
            values = documents.fields(input.values(), "vehicleId", "里程方案", "服务到期时间");
            vehicle = required(values, "vehicleId");
            fleet.lockForReference(who, vehicle);
            if (!Set.of("仪表里程", "GPS里程").contains(required(values, "里程方案")))
                throw new BusinessFault("RULE_INVALID", "请选择仪表里程或GPS里程");
        } else if (resource.equals("alarm")) {
            values = documents.fields(input.values(), "报警项", "报警等级");
            natural = required(values, "报警项");
            if (!List.of("零级", "一级", "二级", "三级").contains(required(values, "报警等级")))
                throw new BusinessFault("RULE_INVALID", "报警等级须为零级至三级");
        } else {
            values =
                    documents.fields(
                            input.values(),
                            "策略名称",
                            "开始时间",
                            "结束时间",
                            "报警限速值(km/h)",
                            "持续时长(秒)",
                            "状态",
                            "vehicleIds",
                            "关联车辆");
            natural = required(values, "策略名称");
            if (!Set.of("报警规则", "超速", "疲劳驾驶").contains(kind))
                throw new BusinessFault("RULE_INVALID", "未知平台规则类型");
            nonNegative(values, "报警限速值(km/h)");
            nonNegative(values, "持续时长(秒)").longValueExact();
            String start = text(values, "开始时间"), end = text(values, "结束时间");
            if (!start.isEmpty()) LocalTime.parse(start);
            if (!end.isEmpty()) LocalTime.parse(end);
            var vehicleIds = vehicleIds(values.get("vehicleIds"));
            vehicleIds.stream().sorted().forEach(value -> fleet.lockForReference(who, value));
            values.put("vehicleIds", vehicleIds);
            values.put("关联车辆数", vehicleIds.size());
        }
        values.put("组织名称", assets.organizationName(who));
        if (vehicle != null)
            return documents.saveResource(
                    who, table(resource), kind, vehicle, input.expectedVersion(), vehicle, values);
        return documents.save(
                who, table(resource), kind, id, input.expectedVersion(), vehicle, natural, values);
    }

    /** 多车设置一次事务提交；前端留空字段应先合并原值，不能清空未选择字段。 */
    public List<Map<String, Object>> batch(
            RequestIdentity who, String resource, String kind, List<RecordChangeBo> rows) {
        if (rows.isEmpty() || rows.size() > 200)
            throw new BusinessFault("BATCH_SIZE_INVALID", "批量设置1至200辆车");
        return rows.stream()
                .sorted(Comparator.comparing(row -> text(row.values(), "vehicleId")))
                .map(row -> save(who, resource, kind, text(row.values(), "vehicleId"), row))
                .toList();
    }

    /** 规则删除受版本保护，已有事件事实不随策略删除。 */
    public void delete(RequestIdentity who, String resource, String kind, String id, long version) {
        documents.remove(who, table(resource), kind, id, version);
    }

    /** 根据日期与里程先到者计算提醒，完整筛选后分页，避免三类提醒挤占同一页。 */
    @Transactional(readOnly = true)
    public BusinessPageVo reminders(RequestIdentity who, BusinessQueryBo query) {
        var policyFilter =
                query.value("vehicleId").isEmpty()
                        ? Map.<String, String>of()
                        : Map.of("vehicleId", query.value("vehicleId"));
        var first =
                documents.search(
                        who,
                        DocumentTable.REMINDER,
                        "reminder",
                        new BusinessQueryBo(1, 200, policyFilter));
        if (first.total() > 5000) throw new BusinessFault("QUERY_TOO_LARGE", "提醒查询最多5000辆车，请筛选车辆");
        var policies = new ArrayList<>(first.rows());
        for (int page = 2; (page - 1L) * 200 < first.total(); page++)
            policies.addAll(
                    documents
                            .search(
                                    who,
                                    DocumentTable.REMINDER,
                                    "reminder",
                                    new BusinessQueryBo(page, 200, policyFilter))
                            .rows());
        var ids = policies.stream().map(row -> text(row, "vehicleId")).toList();
        Map<String, Map<String, Object>> vehicles = new HashMap<>();
        assetRead
                .metadata(who.tenantId(), who.deptId(), ids)
                .forEach(row -> vehicles.put(String.valueOf(row.get("vehicleId")), row));
        Map<String, List<BusinessDocument>> recent = new HashMap<>();
        for (var record : mapper.latestMaintenance(who.tenantId(), who.deptId(), ids))
            recent.computeIfAbsent(record.vehicleId(), id -> new ArrayList<>()).add(record);
        Map<String, BigDecimal> mileage = new HashMap<>();
        for (var sample : telemetry.latest(who.tenantId(), who.deptId(), 5001))
            if (sample.get("mileage") instanceof BigDecimal value)
                mileage.put(String.valueOf(sample.get("vehicle_id")), value);
        List<Map<String, Object>> rows = new ArrayList<>();
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Shanghai"));
        boolean dateFilter =
                query.filters().keySet().stream()
                        .anyMatch(
                                key ->
                                        key.endsWith(":from")
                                                || key.endsWith(":to")
                                                || key.equals("from")
                                                || key.equals("to"));
        QueryWindow window = dateFilter ? QueryWindow.from(query.filters()) : null;
        for (var policy : policies) {
            String vehicle = text(policy, "vehicleId");
            var asset = vehicles.get(vehicle);
            if (asset == null) continue;
            if (!query.value("能源类型").isEmpty() && !query.value("能源类型").equals(text(asset, "能源类型")))
                continue;
            if (!query.value("组织名称").isEmpty() && !query.value("组织名称").equals(text(asset, "组织名称")))
                continue;
            var records = recent.getOrDefault(vehicle, List.of());
            for (String kind : List.of("maintain", "inspection", "insurance")) {
                var matches =
                        records.stream().filter(record -> record.kind().equals(kind)).toList();
                if (kind.equals("maintain") && matches.isEmpty())
                    matches = Collections.singletonList(null);
                for (var record : matches) {
                    Map<String, Object> latest =
                            record == null ? Map.of() : documents.decode(record.valuesJson());
                    String type =
                            kind.equals("maintain")
                                    ? "维保提醒"
                                    : kind.equals("inspection") ? "年检提醒" : "保险提醒";
                    if (!query.value("提醒类型").isEmpty() && !query.value("提醒类型").equals(type))
                        continue;
                    int interval = decimal(policy, "维保间隔天数").intValueExact();
                    LocalDate base =
                            kind.equals("maintain") ? date(latest, "维保日期") : date(latest, "到期日期");
                    if (base == null && kind.equals("maintain")) base = date(policy, "维保初始日期");
                    LocalDate due =
                            kind.equals("maintain")
                                    ? (base == null || interval == 0
                                            ? null
                                            : base.plusDays(interval))
                                    : base;
                    BigDecimal dueKm =
                            kind.equals("maintain") && decimal(policy, "维保间隔里程(km)").signum() > 0
                                    ? decimal(latest, "里程(km)")
                                            .max(decimal(policy, "维保初始里程(km)"))
                                            .add(decimal(policy, "维保间隔里程(km)"))
                                    : null;
                    int lead =
                            decimal(
                                            policy,
                                            kind.equals("maintain")
                                                    ? "维保提醒提前天数"
                                                    : kind.equals("inspection")
                                                            ? "年检提醒提前天数"
                                                            : "保险提醒提前天数")
                                    .intValueExact();
                    BigDecimal current = mileage.get(vehicle),
                            leadKm = decimal(policy, "维保提醒提前里程(km)");
                    LocalDate remind = due == null ? null : due.minusDays(lead);
                    if (due == null && (dueKm == null || current == null)) continue;
                    boolean triggered =
                            calculator.due(
                                    today,
                                    due,
                                    lead,
                                    current,
                                    dueKm != null && current != null ? dueKm : null,
                                    leadKm,
                                    ReminderCalculator.Combination.ANY);
                    if (window != null && remind != null) {
                        Instant at = remind.atStartOfDay(ZoneId.of("Asia/Shanghai")).toInstant();
                        if (at.isBefore(window.from()) || !at.isBefore(window.to())) continue;
                    }
                    var row = new LinkedHashMap<String, Object>(asset);
                    row.putAll(policy);
                    row.put(
                            "_id",
                            vehicle
                                    + "|"
                                    + kind
                                    + "|"
                                    + (record == null ? "initial" : record.id()));
                    row.put("提醒类型", type);
                    row.put("上次维保日期", base);
                    row.put("上次维保里程(km)", decimal(latest, "里程(km)"));
                    row.put(
                            "上次维保后行驶里程(km)",
                            current == null
                                    ? null
                                    : current.subtract(decimal(latest, "里程(km)"))
                                            .max(BigDecimal.ZERO));
                    row.put("到期日期", due);
                    row.put("提醒日期", remind);
                    row.put("下次维保里程(km)", dueKm);
                    row.put("提前提醒天数", lead);
                    row.put("提前提醒里程(km)", leadKm);
                    row.put(
                            "提醒内容",
                            type + (kind.equals("insurance") ? "：" + text(latest, "保险类型") : ""));
                    row.put("已触发", triggered);
                    rows.add(row);
                }
            }
        }
        int from = (int) Math.min(query.offset(), rows.size()),
                to = Math.min(from + query.pageSize(), rows.size());
        return new BusinessPageVo(
                rows.subList(from, to), rows.size(), query.page(), query.pageSize());
    }

    /** 标准化规则分配车辆ID，重复ID不会产生重复触发。 */
    public List<String> vehicleIds(Object input) {
        if (input == null) return List.of();
        if (input instanceof List<?> list)
            return list.stream().map(String::valueOf).distinct().toList();
        return Arrays.stream(input.toString().split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .distinct()
                .toList();
    }

    /** 固定路由映射，不接受任意数据库表名。 */
    private DocumentTable table(String resource) {
        return switch (resource) {
            case "vehicle" -> DocumentTable.VEHICLE_SETTING;
            case "reminder" -> DocumentTable.REMINDER;
            case "alarm" -> DocumentTable.ALARM_RULE;
            case "platform" -> DocumentTable.PLATFORM_RULE;
            default -> throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未知规则类型");
        };
    }
}
