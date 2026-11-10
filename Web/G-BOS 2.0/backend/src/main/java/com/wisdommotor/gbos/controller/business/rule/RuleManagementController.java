package com.wisdommotor.gbos.controller.business.rule;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordDeleteBo;
import com.wisdommotor.gbos.service.business.rule.RuleManagementService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/** 四类规则及提醒的HTTP入口，业务语义由独立服务承担。 */
@RestController
@RequestMapping("/gbos2/rules")
public class RuleManagementController {
    /** 编辑回显与列表使用相同权限和资源范围。 */
    @GetMapping("/{resource}/{kind}/{id}")
    @SaCheckPermission("gbos2:rule:read")
    public R<Map<String, Object>> detail(
            @PathVariable String resource, @PathVariable String kind, @PathVariable String id) {
        return R.ok(service.detail(RequestIdentity.current(), resource, kind, id));
    }

    /** CSV预览确认后的规则批次只提交一次。 */
    @PostMapping("/{resource}/{kind}/import")
    @SaCheckPermission("gbos2:rule:write")
    public R<List<Map<String, Object>>> importRows(
            @PathVariable String resource,
            @PathVariable String kind,
            @RequestBody List<@Valid RecordChangeBo> rows) {
        return R.ok(service.importRows(RequestIdentity.current(), resource, kind, rows));
    }

    /** 删除多个策略时保证同批事务边界。 */
    @PostMapping("/{resource}/{kind}/batch-delete")
    @SaCheckPermission("gbos2:rule:write")
    public R<Void> deleteRows(
            @PathVariable String resource,
            @PathVariable String kind,
            @RequestBody List<@Valid RecordDeleteBo> rows) {
        service.deleteRows(RequestIdentity.current(), resource, kind, rows);
        return R.ok();
    }

    private final RuleManagementService service;

    /** 构造器只接收领域服务。 */
    public RuleManagementController(RuleManagementService service) {
        this.service = service;
    }

    /** 查询车辆设置、提醒、报警或平台策略。 */
    @PostMapping("/{resource}/{kind}/query")
    @SaCheckPermission("gbos2:rule:read")
    public R<BusinessPageVo> query(
            @PathVariable String resource,
            @PathVariable String kind,
            @RequestBody BusinessQueryBo query) {
        return R.ok(service.query(RequestIdentity.current(), resource, kind, query));
    }

    /** 新建平台或报警规则。 */
    @PostMapping("/{resource}/{kind}")
    @SaCheckPermission("gbos2:rule:write")
    public R<Map<String, Object>> create(
            @PathVariable String resource,
            @PathVariable String kind,
            @Valid @RequestBody RecordChangeBo input) {
        return R.ok(service.save(RequestIdentity.current(), resource, kind, null, input));
    }

    /** 编辑规则或单车配置。 */
    @PutMapping("/{resource}/{kind}/{id}")
    @SaCheckPermission("gbos2:rule:write")
    public R<Map<String, Object>> update(
            @PathVariable String resource,
            @PathVariable String kind,
            @PathVariable String id,
            @Valid @RequestBody RecordChangeBo input) {
        return R.ok(service.save(RequestIdentity.current(), resource, kind, id, input));
    }

    /** 删除指定版本规则。 */
    @DeleteMapping("/{resource}/{kind}/{id}")
    @SaCheckPermission("gbos2:rule:write")
    public R<Void> delete(
            @PathVariable String resource,
            @PathVariable String kind,
            @PathVariable String id,
            @RequestParam long expectedVersion) {
        service.delete(RequestIdentity.current(), resource, kind, id, expectedVersion);
        return R.ok();
    }

    /** 批量保存按车辆顺序加锁并原子提交。 */
    @PutMapping("/{resource}/{kind}/batch")
    @SaCheckPermission("gbos2:rule:write")
    public R<List<Map<String, Object>>> batch(
            @PathVariable String resource,
            @PathVariable String kind,
            @RequestBody List<@Valid RecordChangeBo> rows) {
        return R.ok(service.batch(RequestIdentity.current(), resource, kind, rows));
    }

    /** 查询按策略和历史记录计算的提醒。 */
    @PostMapping("/reminders/query")
    @SaCheckPermission("gbos2:rule:read")
    public R<BusinessPageVo> reminders(@RequestBody BusinessQueryBo query) {
        return R.ok(service.reminders(RequestIdentity.current(), query));
    }
}
