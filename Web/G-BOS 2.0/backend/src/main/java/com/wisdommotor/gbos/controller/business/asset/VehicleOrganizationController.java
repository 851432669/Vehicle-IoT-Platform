package com.wisdommotor.gbos.controller.business.asset;

import cn.dev33.satoken.annotation.SaCheckLogin;
import cn.dev33.satoken.annotation.SaCheckRole;
import cn.dev33.satoken.annotation.SaMode;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.service.business.asset.VehicleOrganizationService;
import com.wisdommotor.gbos.domain.business.asset.VehicleOrganizations.*;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@SaCheckLogin
@RequestMapping("/gbos2/vehicle-organizations")
public class VehicleOrganizationController {
    private final VehicleOrganizationService service;

    public VehicleOrganizationController(VehicleOrganizationService service) {
        this.service = service;
    }

    @GetMapping
    public R<Directory> directory() {
        return R.ok(service.directory(RequestIdentity.current()));
    }

    public record Create(String name, String parentId) {}
    public record Rename(String currentName, String name) {}
    public record Transfer(String fromOrganizationId, String toOrganizationId) {}

    @PostMapping
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<Organization> create(@RequestBody Create input) {
        return R.ok(service.create(RequestIdentity.current(), input.name(), input.parentId()));
    }

    @PutMapping("/{id}")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<Organization> rename(@PathVariable String id, @RequestBody Rename input) {
        return R.ok(service.rename(RequestIdentity.current(), id, input.currentName(), input.name()));
    }

    @PutMapping("/vehicles/{id}/transfer")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<TransferResult> transfer(@PathVariable String id, @RequestBody Transfer input) {
        return R.ok(service.transfer(RequestIdentity.current(), id, input.fromOrganizationId(), input.toOrganizationId()));
    }
}
