package com.wisdommotor.gbos.controller.business.asset;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordDeleteBo;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/** asset领域HTTP契约；控制器只做输入绑定与权限检查。 */
@Validated
@RestController
@RequestMapping("/gbos2/assets/{resource}")
public class AssetManagementController {
    /** 多选删除一次提交，避免浏览器并行发请求造成部分删除。 */
    @PostMapping("/batch-delete")
    @SaCheckPermission("gbos2:asset:write")
    public R<Void> deleteRows(
            @PathVariable String resource, @RequestBody List<@Valid RecordDeleteBo> rows) {
        service.deleteRows(RequestIdentity.current(), resource, rows);
        return R.ok();
    }

    private final AssetManagementService service;

    /** 注入领域服务，禁止控制器直接操作Mapper。 */
    public AssetManagementController(AssetManagementService service) {
        this.service = service;
    }

    /** 查询页面筛选后的服务器分页数据。 */
    @PostMapping("/query")
    @SaCheckPermission("gbos2:asset:read")
    public R<BusinessPageVo> query(
            @PathVariable String resource, @Valid @RequestBody BusinessQueryBo input) {
        return R.ok(service.query(RequestIdentity.current(), resource, input));
    }

    /** 读取授权记录详情用于查看和编辑回显。 */
    @GetMapping("/{id}")
    @SaCheckPermission("gbos2:asset:read")
    public R<Map<String, Object>> detail(@PathVariable String resource, @PathVariable String id) {
        return R.ok(service.detail("vehicles".equals(resource) ? RequestIdentity.vehicleData(id) : RequestIdentity.current(), resource, id));
    }

    /** 新增表单由领域服务完成计算和引用检查。 */
    @PostMapping
    @SaCheckPermission("gbos2:asset:write")
    public R<Map<String, Object>> create(
            @PathVariable String resource, @Valid @RequestBody RecordChangeBo input) {
        return R.ok(service.save(RequestIdentity.current(), resource, null, input));
    }

    /** 编辑必须携带读取版本，冲突返回409。 */
    @PutMapping("/{id}")
    @SaCheckPermission("gbos2:asset:write")
    public R<Map<String, Object>> update(
            @PathVariable String resource,
            @PathVariable String id,
            @Valid @RequestBody RecordChangeBo input) {
        if ("vehicles".equals(resource)) cn.dev33.satoken.stp.StpUtil.checkRoleOr("superadmin", "gbos_admin");
        return R.ok(service.save(RequestIdentity.current(), resource, id, input));
    }

    /** 删除只处理授权范围内且版本仍一致的记录。 */
    @DeleteMapping("/{id}")
    @SaCheckPermission("gbos2:asset:write")
    public R<Void> delete(
            @PathVariable String resource,
            @PathVariable String id,
            @RequestParam long expectedVersion) {
        service.delete(RequestIdentity.current(), resource, id, expectedVersion);
        return R.ok();
    }

    /** JSON导入承接前端CSV预览，所有行同事务保存。 */
    @PostMapping("/import")
    @SaCheckPermission("gbos2:asset:write")
    public R<List<Map<String, Object>>> importRows(
            @PathVariable String resource,
            @RequestBody @Size(min = 1, max = 500) List<@Valid RecordChangeBo> rows) {
        return R.ok(service.importRows(RequestIdentity.current(), resource, rows));
    }
}
