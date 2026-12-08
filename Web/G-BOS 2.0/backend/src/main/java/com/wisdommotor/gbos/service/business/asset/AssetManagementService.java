package com.wisdommotor.gbos.service.business.asset;

import com.wisdommotor.gbos.domain.business.document.DocumentTable;
import com.wisdommotor.gbos.common.core.constant.CacheNames;
import com.wisdommotor.gbos.domain.business.fleet.Terminal;
import com.wisdommotor.gbos.domain.business.fleet.bo.BindTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateVehicleBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.UpdateTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.UpdateVehicleBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordDeleteBo;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static com.wisdommotor.gbos.service.business.support.BusinessValues.*;

import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import org.springframework.stereotype.Service;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

/** 车辆、终端与员工完整档案；基础资产和扩展字段在同一事务内保存。 */
@Service
@Transactional
public class AssetManagementService {
    private static final List<String> SOURCE_VEHICLE_FIELDS = List.of(
            "原平台车辆ID", "原平台车牌号", "原平台终端号", "原平台分组", "历史分组");
    /** 批量删除按ID排序并在同一事务内执行，任意引用或版本冲突均回滚整批。 */
    public void deleteRows(RequestIdentity who, String resource, List<RecordDeleteBo> rows) {
        if (rows.isEmpty() || rows.size() > 200)
            throw new BusinessFault("BATCH_SIZE_INVALID", "每批删除1至200条");
        rows.stream()
                .sorted(Comparator.comparing(RecordDeleteBo::id))
                .forEach(row -> delete(who, resource, row.id(), row.expectedVersion()));
    }

    private final FleetService fleet;
    private final FleetMapper assets;
    private final BusinessDocuments documents;
    private final BusinessDocumentMapper mapper;
    private final com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper readMapper;
    private static final String[] VEHICLE_FIELDS = {
        "车牌号",
        "车牌颜色",
        "组织名称",
        "车型",
        "VIN码",
        "自编号",
        "生产厂家",
        "生产序号",
        "出厂日期",
        "车辆状态",
        "能源类型",
        "车厂",
        "车辆照片",
        "其他照片",
        "_terminals"
    };
    private static final String[] TERMINAL_FIELDS = {
        "终端号", "终端类型", "终端型号", "协议类型", "手机号码", "终端厂家", "组织名称", "出厂日期", "GPS数据时区"
    };

    /** 复用基础资产事务服务，扩展持久化不绕过其锁和审计。 */
    public AssetManagementService(
            FleetService fleet,
            FleetMapper assets,
            BusinessDocuments documents,
            BusinessDocumentMapper mapper,
            com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper readMapper) {
        this.fleet = fleet;
        this.assets = assets;
        this.documents = documents;
        this.mapper = mapper;
        this.readMapper = readMapper;
    }

    /** 创建或编辑车辆全字段；车辆终端列表是真实绑定的投影。 */
    public Map<String, Object> vehicle(RequestIdentity who, String id, RecordChangeBo input) {
        var values = documents.fields(input.values(), VEHICLE_FIELDS);
        String plate = required(values, "车牌号");
        String vin = text(values, "VIN码");
        String energy = text(values, "能源类型");
        if (energy.isEmpty()) energy = "未设置";
        String vehicleId;
        if (id == null)
            vehicleId = fleet.createVehicle(who, new CreateVehicleBo(vin, plate, energy)).id();
        else {
            var previous = documents.optional(who, DocumentTable.VEHICLE_PROFILE, "vehicle", id);
            var prior = previous == null ? Map.<String, Object>of() : documents.view(previous);
            for (String key : SOURCE_VEHICLE_FIELDS) {
                if (prior.get(key) != null) values.put(key, prior.get(key));
            }
            if (!text(prior, "原平台车辆ID").isEmpty() && text(prior, "原平台车牌号").isEmpty()) {
                values.put("原平台车牌号", fleet.detail(who, id).plateNo());
            }
            fleet.update(who, id, new UpdateVehicleBo(input.expectedVersion(), vin, plate, energy));
            vehicleId = id;
        }
        values.put("组织名称", organizationName(who));
        values.put("能源类型", energy);
        replaceBindings(who, vehicleId, text(values, "_terminals"));
        Map<String, Object> result =
                documents.saveResource(
                        who,
                        DocumentTable.VEHICLE_PROFILE,
                        "vehicle",
                        vehicleId,
                        profileVersion(who, DocumentTable.VEHICLE_PROFILE, "vehicle", vehicleId),
                        vehicleId,
                        values);
        result.put("_version", fleet.detail(who, vehicleId).version());
        return result;
    }

    /** 终端主记录与扩展信息原子更新，安装状态只能由绑定事实产生。 */
    public Map<String, Object> terminal(RequestIdentity who, String id, RecordChangeBo input) {
        var values = documents.fields(input.values(), TERMINAL_FIELDS);
        String number = required(values, "终端号"), protocol = required(values, "协议类型");
        String terminalId;
        if (id == null)
            terminalId = fleet.createTerminal(who, new CreateTerminalBo(number, protocol)).id();
        else {
            fleet.updateTerminal(
                    who, id, new UpdateTerminalBo(input.expectedVersion(), number, protocol));
            terminalId = id;
        }
        values.put("组织名称", organizationName(who));
        var result =
                documents.saveResource(
                        who,
                        DocumentTable.TERMINAL_PROFILE,
                        "terminal",
                        terminalId,
                        profileVersion(who, DocumentTable.TERMINAL_PROFILE, "terminal", terminalId),
                        null,
                        values);
        result.put("_version", fleet.terminalDetail(who, terminalId).version());
        return result;
    }

    /** 员工属于业务档案，不向sys_user创建隐式登录账号。 */
    public Map<String, Object> employee(RequestIdentity who, String id, RecordChangeBo input) {
        var values = documents.fields(input.values(), "员工姓名", "工号", "组织名称", "人员类型", "员工状态", "手机号码");
        required(values, "员工姓名");
        String employeeNo = required(values, "工号");
        values.put("组织名称", organizationName(who));
        return documents.save(
                who,
                DocumentTable.EMPLOYEE,
                "employee",
                id,
                input.expectedVersion(),
                null,
                employeeNo,
                values);
    }

    /** 按页面查询完整档案；未建立扩展资料的基础档案也可以读取。 */
    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, String resource, BusinessQueryBo query) {
        if (resource.equals("employees"))
            return documents.search(who, DocumentTable.EMPLOYEE, "employee", query);
        table(resource);
        boolean vehicle = resource.equals("vehicles");
        var rows =
                vehicle
                        ? readMapper.vehicles(who.tenantId(), null, query)
                        : readMapper.terminals(who.tenantId(), who.deptId(), query);
        long count =
                vehicle
                        ? readMapper.vehicleCount(who.tenantId(), null, query)
                        : readMapper.terminalCount(who.tenantId(), who.deptId(), query);
        return new BusinessPageVo(rows, count, query.page(), query.pageSize());
    }

    /** 获取详情，基础资产先验证授权，防止通过扩展快照绕过范围。 */
    @Transactional(readOnly = true)
    public Map<String, Object> detail(RequestIdentity who, String resource, String id) {
        if (resource.equals("vehicles")) fleet.detail(who, id);
        if (resource.equals("terminals")) fleet.terminalDetail(who, id);
        if (resource.equals("employees"))
            return documents.view(
                    documents.require(who, table(resource), kind(resource), id, false));
        var base =
                resource.equals("vehicles")
                        ? readMapper
                                .vehicles(
                                        who.tenantId(),
                                        who.deptId(),
                                        new BusinessQueryBo(1, 1, Map.of("vehicleId", id)))
                                .getFirst()
                        : new LinkedHashMap<String, Object>();
        if (resource.equals("terminals")) {
            var terminal = fleet.terminalDetail(who, id);
            base.put("_id", id);
            base.put("终端号", terminal.terminalNo());
            base.put("协议类型", terminal.protocolType());
            base.put("_version", terminal.version());
        }
        var extension = documents.optional(who, table(resource), kind(resource), id);
        var result = new LinkedHashMap<String, Object>(base);
        if (extension != null) result.putAll(documents.decode(extension.valuesJson()));
        if (resource.equals("vehicles")) result.put("组织名称", base.get("组织名称"));
        result.put(
                "_version",
                resource.equals("vehicles")
                        ? fleet.detail(who, id).version()
                        : fleet.terminalDetail(who, id).version());
        result.put("_id", id);
        return result;
    }

    /** 删除保留基础服务引用保护；扩展资料与基础档案同事务移除。 */
    public void delete(RequestIdentity who, String resource, String id, long version) {
        if (resource.equals("vehicles")) {
            for (DocumentTable table : List.of(DocumentTable.MAINTENANCE, DocumentTable.FENCE)) {
                if (mapper.references(table, who.tenantId(), id) > 0)
                    throw new BusinessFault("VEHICLE_IN_USE", "车辆已有业务记录，不能删除");
            }
            fleet.delete(who, id, version);
        } else if (resource.equals("terminals")) fleet.deleteTerminal(who, id, version);
        var extension = documents.optional(who, table(resource), kind(resource), id);
        if (extension != null)
            documents.remove(
                    who,
                    table(resource),
                    kind(resource),
                    id,
                    resource.equals("employees") ? version : extension.version());
    }

    /** 导入使用与单条表单相同的业务规则；任一行失败回滚整批。 */
    public List<Map<String, Object>> importRows(
            RequestIdentity who, String resource, List<RecordChangeBo> rows) {
        if (rows.isEmpty() || rows.size() > 500)
            throw new BusinessFault("IMPORT_SIZE_INVALID", "每次导入1至500行");
        return rows.stream().map(row -> save(who, resource, null, row)).toList();
    }

    /** 资产核心版本约束整个聚合；扩展表使用自身当前CAS版本，兼容旧基础接口编辑。 */
    private long profileVersion(RequestIdentity who, DocumentTable table, String kind, String id) {
        var value = documents.optional(who, table, kind, id);
        return value == null ? 0 : value.version();
    }

    /** 资源路由只允许三个明确的资产领域。 */
    public Map<String, Object> save(
            RequestIdentity who, String resource, String id, RecordChangeBo input) {
        return switch (resource) {
            case "vehicles" -> vehicle(who, id, input);
            case "terminals" -> terminal(who, id, input);
            case "employees" -> employee(who, id, input);
            default -> throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未知资产类型");
        };
    }

    /** 页面组织名称来自受信系统表，而不是请求自报的名称。 */
    public String organizationName(RequestIdentity who) {
        String name = assets.departmentName(who.tenantId(), who.deptId());
        return name == null ? String.valueOf(who.deptId()) : name;
    }

    @CacheEvict(cacheNames = CacheNames.SYS_DEPT, key = "#who.deptId()")
    public String renameOrganization(RequestIdentity who, String currentName, String requestedName) {
        String name = requestedName == null ? "" : requestedName.strip();
        if (name.isEmpty() || name.length() > 30) {
            throw new BusinessFault("ORGANIZATION_NAME_INVALID", "组织名称应为 1 至 30 个字符。");
        }
        String existing = assets.departmentName(who.tenantId(), who.deptId());
        if (existing == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "当前组织不存在或不可访问。");
        if (!existing.equals(currentName) ||
                (!existing.equals(name) && assets.renameDepartment(who.tenantId(), who.deptId(), existing, name) != 1)) {
            throw new BusinessFault("ORGANIZATION_NAME_CONFLICT", "组织名称已变化，请刷新后重试。");
        }
        return name;
    }

    /** 终端列表以车辆锁为起点，按终端ID排序锁定，统一多终端变更顺序。 */
    private void replaceBindings(RequestIdentity who, String vehicleId, String json) {
        if (json.isBlank()) return;
        var requested = documents.parseItems(json);
        assets.lockVehicle(who.tenantId(), who.deptId(), vehicleId);
        var terminals =
                requested.stream()
                        .map(
                                value -> {
                                    String terminalNo = required(value, "终端号");
                                    Terminal terminal =
                                            assets.terminalByNumber(
                                                    who.tenantId(), who.deptId(), terminalNo);
                                    if (terminal == null)
                                        throw new BusinessFault(
                                                "BINDING_INVALID", "请先建立终端档案：" + terminalNo);
                                    return terminal;
                                })
                        .sorted(Comparator.comparing(Terminal::id))
                        .toList();
        var active = assets.activeBindings(who.tenantId(), who.deptId(), vehicleId, Instant.now());
        Set<String> lockIds = new TreeSet<>();
        terminals.forEach(terminal -> lockIds.add(terminal.id()));
        active.forEach(binding -> lockIds.add(String.valueOf(binding.get("terminal_id"))));
        for (String terminal : lockIds) assets.lockTerminal(who.tenantId(), who.deptId(), terminal);
        Set<String> keep = new HashSet<>();
        for (Terminal terminal : terminals) {
            if (!keep.add(terminal.id())) throw new BusinessFault("BINDING_INVALID", "同一终端不能重复绑定");
            boolean bound =
                    active.stream()
                            .anyMatch(
                                    row ->
                                            terminal.id()
                                                    .equals(
                                                            String.valueOf(
                                                                    row.get("terminal_id"))));
            if (!bound)
                fleet.bind(who, new BindTerminalBo(vehicleId, terminal.id(), Instant.now()));
        }
        for (var binding : active)
            if (!keep.contains(String.valueOf(binding.get("terminal_id")))) {
                assets.lockTerminal(
                        who.tenantId(), who.deptId(), String.valueOf(binding.get("terminal_id")));
                assets.endBinding(
                        who.tenantId(),
                        who.deptId(),
                        String.valueOf(binding.get("id")),
                        Instant.now());
            }
    }

    /** 资产路由映射到固定表集合。 */
    private DocumentTable table(String resource) {
        return switch (resource) {
            case "vehicles" -> DocumentTable.VEHICLE_PROFILE;
            case "terminals" -> DocumentTable.TERMINAL_PROFILE;
            case "employees" -> DocumentTable.EMPLOYEE;
            default -> throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未知资产类型");
        };
    }

    /** 保持资源复数路径与持久化类型标识明确对应。 */
    private String kind(String resource) {
        return switch (resource) {
            case "vehicles" -> "vehicle";
            case "terminals" -> "terminal";
            case "employees" -> "employee";
            default -> throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "未知资产类型");
        };
    }
}
