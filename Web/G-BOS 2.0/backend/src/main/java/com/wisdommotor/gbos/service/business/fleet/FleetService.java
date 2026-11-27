package com.wisdommotor.gbos.service.business.fleet;

import com.wisdommotor.gbos.domain.business.fleet.BindingInterval;
import com.wisdommotor.gbos.domain.business.fleet.Terminal;
import com.wisdommotor.gbos.domain.business.fleet.Vehicle;
import com.wisdommotor.gbos.domain.business.fleet.bo.BindTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateVehicleBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.ImportVehiclesBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.UpdateTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.UpdateVehicleBo;
import com.wisdommotor.gbos.domain.business.fleet.vo.TerminalPageVo;
import com.wisdommotor.gbos.domain.business.fleet.vo.TerminalVo;
import com.wisdommotor.gbos.domain.business.fleet.vo.VehiclePageVo;
import com.wisdommotor.gbos.domain.business.fleet.vo.VehicleVo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** GB-030/031/CX-009：真实关系表保存档案及终端绑定。 */
@Service
public class FleetService {
    private final FleetMapper mapper;
    private final CanReceptionMapper reception;

    /** 注入资产Mapper，所有写入沿用事务和审计。 */
    public FleetService(FleetMapper mapper, CanReceptionMapper reception) {
        this.mapper = mapper;
        this.reception = reception;
    }

    /** 新车归属由当前身份决定，唯一性由数据库原子保证。 */
    @Transactional
    public VehicleVo createVehicle(RequestIdentity who, CreateVehicleBo bo) {
        Vehicle v =
                new Vehicle(
                        UUID.randomUUID().toString(),
                        who.tenantId(),
                        who.deptId(),
                        normalizedVin(bo.vin()),
                        bo.plateNo().trim(),
                        bo.energyType().trim(),
                        0);
        mapper.insertVehicle(v);
        audit(who, v, "CREATE");
        return VehicleVo.from(v);
    }

    /** 新建设备不自动绑定车辆，标识与协议类型去除首尾空白。 */
    @Transactional
    public TerminalVo createTerminal(RequestIdentity who, CreateTerminalBo bo) {
        Terminal t =
                new Terminal(
                        UUID.randomUUID().toString(),
                        who.tenantId(),
                        who.deptId(),
                        bo.terminalNo().trim(),
                        bo.protocolType().trim(),
                        0);
        mapper.insertTerminal(t);
        auditTerminal(who, t, "CREATE");
        return TerminalVo.from(t);
    }

    /** 逐资源检查归属并锁住设备后建立新绑定；不擅自解除其他车辆的绑定。 */
    @Transactional
    public String bind(RequestIdentity who, BindTerminalBo bo) {
        new BindingInterval(bo.startsAt(), null);
        if (mapper.lockVehicle(who.tenantId(), who.deptId(), bo.vehicleId()) == null)
            throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "车辆不存在或不可访问");
        Terminal t = mapper.lockTerminal(who.tenantId(), who.deptId(), bo.terminalId());
        if (t == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "终端不存在或不可访问");
        if (mapper.overlapping(who.tenantId(), t.id(), bo.startsAt()) != 0)
            throw new BusinessFault("TERMINAL_ALREADY_BOUND", "终端绑定区间冲突");
        String id = UUID.randomUUID().toString();
        mapper.bind(id, who.tenantId(), who.deptId(), bo.vehicleId(), t.id(), bo.startsAt());
        return id;
    }

    /** 服务器筛选和分页，关键词只作为字面子串，不放行SQL通配符。 */
    public VehiclePageVo search(
            RequestIdentity who, int page, int pageSize, String keyword, String energyType) {
        if (page < 1 || pageSize < 1 || pageSize > 200)
            throw new BusinessFault("PAGE_INVALID", "页码须为正，每页最多200条");
        String q = escapedKeyword(keyword), energy = normalizedFilter(energyType, 32, "能源类型");
        var rows =
                mapper
                        .search(
                                who.tenantId(),
                                who.deptId(),
                                q,
                                energy,
                                pageSize,
                                ((long) page - 1) * pageSize)
                        .stream()
                        .map(VehicleVo::from)
                        .toList();
        return new VehiclePageVo(
                rows, mapper.searchCount(who.tenantId(), who.deptId(), q, energy), page, pageSize);
    }

    /** 详情与列表使用相同范围，无法访问时不泄露资源存在性。 */
    public VehicleVo detail(RequestIdentity who, String id) {
        return VehicleVo.from(requireVehicle(who, id, false));
    }

    /** 建立业务引用前锁定资产，与删除沿用同一行锁，避免生成孤立事实。 */
    public VehicleVo lockForReference(RequestIdentity who, String id) {
        return VehicleVo.from(requireVehicle(who, id, true));
    }

    public void lockForReferences(RequestIdentity who, Set<String> ids) {
        var locked = mapper.lockVehicleIds(who.tenantId(), who.deptId(), ids);
        if (locked.size() != ids.size()) {
            ids.forEach(id -> requireVehicle(who, id, true));
        }
    }

    /** 编辑与审计原子提交；旧版本不得覆盖新版本。 */
    @Transactional
    public VehicleVo update(RequestIdentity who, String id, UpdateVehicleBo bo) {
        Vehicle current = requireVehicle(who, id, true);
        checkVersion(current, bo.expectedVersion());
        Vehicle changed =
                new Vehicle(
                        id,
                        who.tenantId(),
                        who.deptId(),
                        normalizedVin(bo.vin()),
                        bo.plateNo().trim(),
                        bo.energyType().trim(),
                        current.version());
        audit(who, current, "UPDATE_BEFORE");
        if (mapper.updateVehicle(changed) != 1)
            throw new BusinessFault("VEHICLE_VERSION_CONFLICT", "档案已更新，请重新读取");
        Vehicle updated =
                new Vehicle(
                        id,
                        who.tenantId(),
                        who.deptId(),
                        changed.vin(),
                        changed.plateNo(),
                        changed.energyType(),
                        current.version() + 1);
        audit(who, updated, "UPDATE_AFTER");
        return VehicleVo.from(updated);
    }

    /** 有引用档案禁止删除；未引用档案删除仍保留审计，不删除其他业务记录。 */
    @Transactional
    public void delete(RequestIdentity who, String id, long version) {
        Vehicle current = requireVehicle(who, id, true);
        checkVersion(current, version);
        if (mapper.vehicleReferences(who.tenantId(), id) > 0 || reception.hasArchivedVehicle(who.tenantId(), id))
            throw new BusinessFault("VEHICLE_IN_USE", "车辆已有绑定或报警记录，不能删除");
        audit(who, current, "DELETE");
        if (mapper.deleteVehicle(who.tenantId(), who.deptId(), id, version) != 1)
            throw new BusinessFault("VEHICLE_VERSION_CONFLICT", "档案已更新，请重新读取");
    }

    /** 最多500行整批导入，任一冲突回滚整批及审计；不覆盖已有VIN。 */
    @Transactional
    public List<VehicleVo> importVehicles(RequestIdentity who, ImportVehiclesBo bo) {
        if (bo.rows() == null || bo.rows().isEmpty() || bo.rows().size() > 500)
            throw new BusinessFault("IMPORT_SIZE_INVALID", "每次导入1至500行");
        Set<String> vins = new HashSet<>();
        List<VehicleVo> result = new ArrayList<>();
        for (CreateVehicleBo row : bo.rows()) {
            String vin = normalizedVin(row.vin());
            if (vin != null && !vins.add(vin))
                throw new BusinessFault("IMPORT_DUPLICATE_VIN", "文件中存在重复VIN，整批未导入");
            result.add(createVehicle(who, row));
        }
        return List.copyOf(result);
    }

    /** 小批量导出最多5000行，筛选与列表一致，拒绝悄悄截断。 */
    public List<VehicleVo> exportVehicles(RequestIdentity who, String keyword, String energyType) {
        var rows =
                mapper.search(
                        who.tenantId(),
                        who.deptId(),
                        escapedKeyword(keyword),
                        normalizedFilter(energyType, 32, "能源类型"),
                        5001,
                        0);
        if (rows.size() > 5000) throw new BusinessFault("EXPORT_TOO_LARGE", "导出最多5000行，请缩小筛选范围");
        return rows.stream().map(VehicleVo::from).toList();
    }

    /** 终端列表与车辆列表使用相同的分页和字面筛选规则。 */
    public TerminalPageVo searchTerminals(
            RequestIdentity who, int page, int pageSize, String keyword, String protocolType) {
        if (page < 1 || pageSize < 1 || pageSize > 200)
            throw new BusinessFault("PAGE_INVALID", "页码须为正，每页最多200条");
        String q = escapedKeyword(keyword), protocol = normalizedFilter(protocolType, 64, "协议类型");
        var rows =
                mapper
                        .searchTerminals(
                                who.tenantId(),
                                who.deptId(),
                                q,
                                protocol,
                                pageSize,
                                ((long) page - 1) * pageSize)
                        .stream()
                        .map(TerminalVo::from)
                        .toList();
        return new TerminalPageVo(
                rows,
                mapper.searchTerminalCount(who.tenantId(), who.deptId(), q, protocol),
                page,
                pageSize);
    }

    /** 终端详情沿用租户与组织范围。 */
    public TerminalVo terminalDetail(RequestIdentity who, String id) {
        return TerminalVo.from(requireTerminal(who, id, false));
    }

    /** 终端编辑与审计原子提交，标识冲突由数据库唯一键拒绝。 */
    @Transactional
    public TerminalVo updateTerminal(RequestIdentity who, String id, UpdateTerminalBo bo) {
        Terminal current = requireTerminal(who, id, true);
        checkTerminalVersion(current, bo.expectedVersion());
        Terminal changed =
                new Terminal(
                        id,
                        who.tenantId(),
                        who.deptId(),
                        bo.terminalNo().trim(),
                        bo.protocolType().trim(),
                        current.version());
        auditTerminal(who, current, "UPDATE_BEFORE");
        if (mapper.updateTerminal(changed) != 1)
            throw new BusinessFault("TERMINAL_VERSION_CONFLICT", "终端已更新，请重新读取");
        Terminal updated =
                new Terminal(
                        id,
                        who.tenantId(),
                        who.deptId(),
                        changed.terminalNo(),
                        changed.protocolType(),
                        current.version() + 1);
        auditTerminal(who, updated, "UPDATE_AFTER");
        return TerminalVo.from(updated);
    }

    /** 有绑定历史时禁止删除终端，避免破坏车辆与设备的事实链。 */
    @Transactional
    public void deleteTerminal(RequestIdentity who, String id, long version) {
        Terminal current = requireTerminal(who, id, true);
        checkTerminalVersion(current, version);
        if (mapper.terminalReferences(who.tenantId(), id) > 0)
            throw new BusinessFault("TERMINAL_IN_USE", "终端已有绑定记录，不能删除");
        auditTerminal(who, current, "DELETE");
        if (mapper.deleteTerminal(who.tenantId(), who.deptId(), id, version) != 1)
            throw new BusinessFault("TERMINAL_VERSION_CONFLICT", "终端已更新，请重新读取");
    }

    /** 统一资源读取边界，写入时使用数据库行锁。 */
    private Vehicle requireVehicle(RequestIdentity who, String id, boolean lock) {
        Vehicle v =
                lock
                        ? mapper.lockVehicle(who.tenantId(), who.deptId(), id)
                        : mapper.vehicle(who.tenantId(), who.deptId(), id);
        if (v == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "车辆不存在或不可访问");
        return v;
    }

    /** 终端读取与车辆一致，写入时使用数据库行锁。 */
    private Terminal requireTerminal(RequestIdentity who, String id, boolean lock) {
        Terminal t =
                lock
                        ? mapper.lockTerminal(who.tenantId(), who.deptId(), id)
                        : mapper.terminal(who.tenantId(), who.deptId(), id);
        if (t == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "终端不存在或不可访问");
        return t;
    }

    /** 所有变更要求准确的读取版本。 */
    private void checkVersion(Vehicle v, long expected) {
        if (v.version() != expected)
            throw new BusinessFault("VEHICLE_VERSION_CONFLICT", "档案已更新，请重新读取");
    }

    /** 终端变更同样要求准确的读取版本。 */
    private void checkTerminalVersion(Terminal t, long expected) {
        if (t.version() != expected)
            throw new BusinessFault("TERMINAL_VERSION_CONFLICT", "终端已更新，请重新读取");
    }

    /** 规范化筛选值，同时限制输入跨度。 */
    private String escapedKeyword(String input) {
        String q = input == null ? "" : input.trim();
        if (q.length() > 64) throw new BusinessFault("QUERY_INVALID", "关键词最多64字");
        return q.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }

    /** 筛选值使用精确匹配，不预设尚未确认的枚举。 */
    private String normalizedFilter(String input, int max, String label) {
        String value = input == null ? "" : input.trim();
        if (value.length() > max)
            throw new BusinessFault("QUERY_INVALID", label + "最多" + max + "字");
        return value;
    }

    /** VIN在3008表单可选；空值存NULL，唯一键只约束真实填写的VIN。 */
    private String normalizedVin(String vin) {
        return vin == null || vin.isBlank() ? null : vin.trim();
    }

    /** 保留操作者与车辆字段快照；审计异常由事务统一回滚。 */
    private void audit(RequestIdentity who, Vehicle v, String action) {
        mapper.auditVehicle(
                UUID.randomUUID().toString(), v, action, who.userId(), java.time.Instant.now());
    }

    /** 终端审计与车辆审计采用相同的事务边界。 */
    private void auditTerminal(RequestIdentity who, Terminal t, String action) {
        mapper.auditTerminal(
                UUID.randomUUID().toString(), t, action, who.userId(), java.time.Instant.now());
    }
}
