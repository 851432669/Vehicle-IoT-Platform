package com.wisdommotor.gbos.controller.business.protocol;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordDeleteBo;
import com.wisdommotor.gbos.service.business.protocol.ProtocolRegistryService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/** protocol领域HTTP契约；控制器只做输入绑定与权限检查。 */
@Validated
@RestController
@RequestMapping("/gbos2/protocols/{kind}")
public class ProtocolRegistryController {
    /** 多选删除一次提交，避免浏览器并行发请求造成部分删除。 */
    @PostMapping("/batch-delete")
    @SaCheckPermission("gbos2:protocol:write")
    public R<Void> deleteRows(
            @PathVariable String kind, @RequestBody List<@Valid RecordDeleteBo> rows) {
        service.deleteRows(RequestIdentity.current(), kind, rows);
        return R.ok();
    }

    private final ProtocolRegistryService service;

    /** 注入领域服务，禁止控制器直接操作Mapper。 */
    public ProtocolRegistryController(ProtocolRegistryService service) {
        this.service = service;
    }

    /** 查询页面筛选后的服务器分页数据。 */
    @PostMapping("/query")
    @SaCheckPermission("gbos2:protocol:read")
    public R<BusinessPageVo> query(
            @PathVariable String kind, @Valid @RequestBody BusinessQueryBo input) {
        return R.ok(service.query(RequestIdentity.current(), kind, input));
    }

    /** 联动选项来自完整授权协议，不受分页或客户端旧演示选项影响。 */
    @PostMapping("/options")
    @SaCheckPermission("gbos2:protocol:read")
    public R<Map<String,Object>> options(@PathVariable String kind,@RequestBody Map<String,String> selected) {
        if(!kind.equals("resolution")) throw new com.wisdommotor.gbos.domain.business.support.BusinessFault("RESOURCE_NOT_ACCESSIBLE","该类型没有解析层级");
        return R.ok(service.options(RequestIdentity.current(),selected));
    }

    /** 读取授权记录详情用于查看和编辑回显。 */
    @GetMapping("/{id}")
    @SaCheckPermission("gbos2:protocol:read")
    public R<Map<String, Object>> detail(@PathVariable String kind, @PathVariable String id) {
        return R.ok(service.detail(RequestIdentity.current(), kind, id));
    }

    /** 新增表单由领域服务完成计算和引用检查。 */
    @PostMapping
    @SaCheckPermission("gbos2:protocol:write")
    public R<Map<String, Object>> create(
            @PathVariable String kind, @Valid @RequestBody RecordChangeBo input) {
        return R.ok(service.save(RequestIdentity.current(), kind, null, input));
    }

    /** 编辑必须携带读取版本，冲突返回409。 */
    @PutMapping("/{id}")
    @SaCheckPermission("gbos2:protocol:write")
    public R<Map<String, Object>> update(
            @PathVariable String kind,
            @PathVariable String id,
            @Valid @RequestBody RecordChangeBo input) {
        return R.ok(service.save(RequestIdentity.current(), kind, id, input));
    }

    /** 删除只处理授权范围内且版本仍一致的记录。 */
    @DeleteMapping("/{id}")
    @SaCheckPermission("gbos2:protocol:write")
    public R<Void> delete(
            @PathVariable String kind,
            @PathVariable String id,
            @RequestParam long expectedVersion) {
        service.delete(RequestIdentity.current(), kind, id, expectedVersion);
        return R.ok();
    }

    /** JSON导入承接前端CSV预览，所有行同事务保存。 */
    @PostMapping("/import")
    @SaCheckPermission("gbos2:protocol:write")
    public R<List<Map<String, Object>>> importRows(
            @PathVariable String kind,
            @RequestBody @Size(min = 1, max = 500) List<@Valid RecordChangeBo> rows) {
        return R.ok(service.importRows(RequestIdentity.current(), kind, rows));
    }
}
