package org.dromara.web.integration.n8n.controller;

import cn.dev33.satoken.annotation.SaCheckPermission;
import cn.dev33.satoken.annotation.SaCheckRole;
import lombok.RequiredArgsConstructor;
import org.dromara.common.core.constant.TenantConstants;
import org.dromara.common.core.domain.R;
import org.dromara.web.integration.n8n.domain.bo.*;
import org.dromara.web.integration.n8n.domain.vo.*;
import org.dromara.web.integration.n8n.service.N8nWorkflowService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Validated
@RestController
@RequiredArgsConstructor
@RequestMapping("/integration/n8n")
@SaCheckRole(TenantConstants.SUPER_ADMIN_ROLE_KEY)
public class N8nWorkflowController {
    private final N8nWorkflowService service;

    @GetMapping("/status")
    @SaCheckPermission("integration:n8n:query")
    public R<N8nStatusVo> status() { return R.ok(service.status()); }

    @GetMapping("/batches")
    @SaCheckPermission("integration:n8n:query")
    public R<java.util.List<N8nBatchViewVo>> list() { return R.ok(service.list()); }

    @GetMapping("/batches/{batchId}")
    @SaCheckPermission("integration:n8n:query")
    public R<N8nBatchViewVo> batch(@PathVariable String batchId) { return R.ok(service.batch(batchId)); }

    @PostMapping("/batches")
    @SaCheckPermission("integration:n8n:upload")
    public R<N8nBatchVo> create(@Validated @RequestBody N8nCreateBatchBo body) {
        return R.ok(service.create(body.count()));
    }

    @PostMapping(value = "/batches/{batchId}/files/{index}", consumes = "multipart/form-data")
    @SaCheckPermission("integration:n8n:upload")
    public R<N8nUploadVo> upload(@PathVariable String batchId, @PathVariable int index,
                                @RequestPart("file") MultipartFile file) {
        return R.ok(service.upload(batchId, index, file));
    }

    @PostMapping("/batches/{batchId}/start")
    @SaCheckPermission("integration:n8n:execute")
    public R<N8nBatchVo> start(@PathVariable String batchId, @RequestBody N8nStartBatchBo body) {
        return R.ok(service.start(batchId, body.confirmExternalEffects()));
    }
}
