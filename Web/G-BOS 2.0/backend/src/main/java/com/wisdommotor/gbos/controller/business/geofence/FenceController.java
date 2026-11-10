package com.wisdommotor.gbos.controller.business.geofence;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.service.business.geofence.FenceService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.Map;

/** 围栏持久化与几何命中接口，不承担地图供应商坐标转换。 */
@RestController
@RequestMapping("/gbos2/fences")
public class FenceController {
    private final FenceService service;

    /** 注入围栏领域服务。 */
    public FenceController(FenceService service) {
        this.service = service;
    }

    /** 查询已保存围栏。 */
    @PostMapping("/query")
    @SaCheckPermission("gbos2:fence:read")
    public R<BusinessPageVo> query(@RequestBody BusinessQueryBo input) {
        return R.ok(service.query(RequestIdentity.current(), input));
    }

    /** 新建围栏时检查顶点、有效期与车辆分配。 */
    @PostMapping
    @SaCheckPermission("gbos2:fence:write")
    public R<Map<String, Object>> create(@Valid @RequestBody RecordChangeBo input) {
        return R.ok(service.save(RequestIdentity.current(), null, input));
    }

    /** 版本化编辑现有围栏。 */
    @PutMapping("/{id}")
    @SaCheckPermission("gbos2:fence:write")
    public R<Map<String, Object>> update(
            @PathVariable String id, @Valid @RequestBody RecordChangeBo input) {
        return R.ok(service.save(RequestIdentity.current(), id, input));
    }

    /** 删除围栏保留其历史事件。 */
    @DeleteMapping("/{id}")
    @SaCheckPermission("gbos2:fence:write")
    public R<Void> delete(@PathVariable String id, @RequestParam long expectedVersion) {
        service.delete(RequestIdentity.current(), id, expectedVersion);
        return R.ok();
    }

    /** 校验指定坐标与日期是否命中围栏，用于预览和接入验收。 */
    @GetMapping("/{id}/contains")
    @SaCheckPermission("gbos2:fence:read")
    public R<Boolean> contains(
            @PathVariable String id,
            @RequestParam double x,
            @RequestParam double y,
            @RequestParam String coordinateSystem,
            @RequestParam LocalDate date) {
        return R.ok(service.contains(RequestIdentity.current(), id, x, y, coordinateSystem, date));
    }
}
