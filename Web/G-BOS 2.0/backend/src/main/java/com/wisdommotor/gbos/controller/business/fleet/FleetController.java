package com.wisdommotor.gbos.controller.business.fleet;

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
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;

import com.wisdommotor.gbos.common.core.domain.R;
import org.springframework.web.bind.annotation.*;

/** 资产MVC入口，业务规则和持久化委托给Service。 */
@RestController
@RequestMapping("/gbos2/fleet")
public class FleetController {
    private final FleetService service;

    /** 注入资产服务，避免控制器直接访问持久层。 */
    public FleetController(FleetService service) {
        this.service = service;
    }

    /** 查询当前组织车辆分页。 */
    @GetMapping("/vehicles")
    @SaCheckPermission("gbos2:vehicle:list")
    public R<VehiclePageVo> vehicles(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(defaultValue = "") String keyword,
            @RequestParam(defaultValue = "") String energyType) {
        return R.ok(service.search(RequestIdentity.current(), page, pageSize, keyword, energyType));
    }

    /** 创建车辆档案。 */
    @PostMapping("/vehicles")
    @SaCheckPermission("gbos2:vehicle:add")
    public R<VehicleVo> createVehicle(@Valid @RequestBody CreateVehicleBo bo) {
        return R.ok(service.createVehicle(RequestIdentity.current(), bo));
    }

    /** 查询当前组织终端分页，供终端列表和绑定选择使用。 */
    @GetMapping("/terminals")
    @SaCheckPermission("gbos2:terminal:list")
    public R<TerminalPageVo> terminals(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(defaultValue = "") String keyword,
            @RequestParam(defaultValue = "") String protocolType) {
        return R.ok(
                service.searchTerminals(
                        RequestIdentity.current(), page, pageSize, keyword, protocolType));
    }

    /** 创建终端档案。 */
    @PostMapping("/terminals")
    @SaCheckPermission("gbos2:terminal:add")
    public R<TerminalVo> createTerminal(@Valid @RequestBody CreateTerminalBo bo) {
        return R.ok(service.createTerminal(RequestIdentity.current(), bo));
    }

    /** 读取终端详情，供编辑表单回显。 */
    @GetMapping("/terminals/{id}")
    @SaCheckPermission("gbos2:terminal:query")
    public R<TerminalVo> terminalDetail(@PathVariable String id) {
        return R.ok(service.terminalDetail(RequestIdentity.current(), id));
    }

    /** 编辑终端白名单字段并携带版本。 */
    @PutMapping("/terminals/{id}")
    @SaCheckPermission("gbos2:terminal:edit")
    public R<TerminalVo> updateTerminal(
            @PathVariable String id, @Valid @RequestBody UpdateTerminalBo bo) {
        return R.ok(service.updateTerminal(RequestIdentity.current(), id, bo));
    }

    /** 删除前必须由界面明确确认并传入当前版本。 */
    @DeleteMapping("/terminals/{id}")
    @SaCheckPermission("gbos2:terminal:remove")
    public R<Void> deleteTerminal(@PathVariable String id, @RequestParam long expectedVersion) {
        service.deleteTerminal(RequestIdentity.current(), id, expectedVersion);
        return R.ok();
    }

    /** 绑定授权车辆与设备，记录生效时间。 */
    @PostMapping("/bindings")
    @SaCheckPermission("gbos2:terminal:bind")
    public R<String> bind(@Valid @RequestBody BindTerminalBo bo) {
        return R.ok("操作成功", service.bind(RequestIdentity.current(), bo));
    }

    /** 读取单车详情，供详情面板和编辑表单使用。 */
    @GetMapping("/vehicles/{id}")
    @SaCheckPermission("gbos2:vehicle:query")
    public R<VehicleVo> detail(@PathVariable String id) {
        return R.ok(service.detail(RequestIdentity.current(), id));
    }

    /** 编辑档案白名单字段并携带版本。 */
    @PutMapping("/vehicles/{id}")
    @SaCheckPermission("gbos2:vehicle:edit")
    public R<VehicleVo> update(@PathVariable String id, @Valid @RequestBody UpdateVehicleBo bo) {
        return R.ok(service.update(RequestIdentity.current(), id, bo));
    }

    /** 删除前必须由界面明确确认并传入当前版本。 */
    @DeleteMapping("/vehicles/{id}")
    @SaCheckPermission("gbos2:vehicle:remove")
    public R<Void> delete(@PathVariable String id, @RequestParam long expectedVersion) {
        service.delete(RequestIdentity.current(), id, expectedVersion);
        return R.ok();
    }

    /** 标准化小批量JSON导入，前端CSV解析不替代服务端行校验。 */
    @PostMapping("/vehicles/import")
    @SaCheckPermission("gbos2:vehicle:import")
    public R<java.util.List<VehicleVo>> importVehicles(@Valid @RequestBody ImportVehiclesBo bo) {
        return R.ok(service.importVehicles(RequestIdentity.current(), bo));
    }

    /** 输出同筛选范围白名单数据，由前端生成CSV下载。 */
    @GetMapping("/vehicles/export")
    @SaCheckPermission("gbos2:vehicle:export")
    public R<java.util.List<VehicleVo>> export(
            @RequestParam(defaultValue = "") String keyword,
            @RequestParam(defaultValue = "") String energyType) {
        return R.ok(service.exportVehicles(RequestIdentity.current(), keyword, energyType));
    }
}
