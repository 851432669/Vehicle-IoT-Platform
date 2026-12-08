package com.wisdommotor.gbos.controller.business.monitoring;

import com.wisdommotor.gbos.domain.business.monitoring.bo.UserHabitBo;
import com.wisdommotor.gbos.domain.business.monitoring.bo.VehiclePreferenceBo;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.service.business.monitoring.MonitoringService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;
import cn.dev33.satoken.annotation.SaMode;

import jakarta.validation.Valid;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.web.bind.annotation.*;

/** 监控车辆树、地图快照和个人收藏入口。 */
@RestController
@RequestMapping("/gbos2/monitor")
public class MonitoringController {
    private final MonitoringService service;

    /** 注入监控读写服务。 */
    public MonitoringController(MonitoringService service) {
        this.service = service;
    }

    /** 状态/搜索/收藏/分组和手动刷新共用监控查询。 */
    @PostMapping("/query")
    @SaCheckPermission("gbos2:monitor:read")
    public R<BusinessPageVo> query(@RequestBody BusinessQueryBo query) {
        return R.ok(service.query(RequestIdentity.vehicleData(query.value("vehicleId")), query));
    }

    /** 按精确标识查找车辆，鉴权同时支持监控与资产查看角色。 */
    @PostMapping("/vehicles/resolve")
    @SaCheckPermission(value = {"gbos2:monitor:read", "gbos2:asset:read"}, mode = SaMode.OR)
    public R<java.util.List<java.util.Map<String, String>>> resolveVehicle(@Valid @RequestBody VehicleIdentifier input) {
        return R.ok(service.resolveVehicle(RequestIdentity.vehicleData(), input.identifier()));
    }

    public record VehicleIdentifier(@jakarta.validation.constraints.NotBlank String identifier) {}

    /** 读取个人使用习惯，普通监控用户即可管理自己的偏好。 */
    @GetMapping("/habit")
    @SaCheckPermission("gbos2:monitor:read")
    public R<java.util.Map<String, Object>> habit() {
        return R.ok(service.habit(RequestIdentity.current()));
    }

    /** 保存刷新间隔和显示偏好，不修改其他用户配置。 */
    @PutMapping("/habit")
    @SaCheckPermission("gbos2:monitor:read")
    public R<Void> habit(@Valid @RequestBody UserHabitBo input) {
        service.habit(RequestIdentity.current(), input);
        return R.ok();
    }

    /** 保存个人车辆收藏及分组。 */
    @PutMapping("/vehicles/{id}/preference")
    @SaCheckPermission("gbos2:monitor:read")
    public R<Void> preference(
            @PathVariable String id, @Valid @RequestBody VehiclePreferenceBo input) {
        service.preference(RequestIdentity.current(), id, input.favorite(), input.group());
        return R.ok();
    }
}
