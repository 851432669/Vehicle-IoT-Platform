package com.wisdommotor.gbos.controller.business.asset;

import cn.dev33.satoken.annotation.SaCheckRole;
import cn.dev33.satoken.annotation.SaMode;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/gbos2/organization/current")
public class CurrentOrganizationController {
    private final AssetManagementService assets;

    public CurrentOrganizationController(AssetManagementService assets) {
        this.assets = assets;
    }

    @GetMapping
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<Map<String, String>> current() {
        var who = RequestIdentity.current();
        return R.ok(organization(who, assets.organizationName(who)));
    }

    public record Rename(String currentName, String name) {}

    @PutMapping
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<Map<String, String>> rename(@RequestBody Rename input) {
        var who = RequestIdentity.current();
        return R.ok(organization(who, assets.renameOrganization(who, input.currentName(), input.name())));
    }

    private static Map<String, String> organization(RequestIdentity who, String name) {
        return Map.of("id", String.valueOf(who.deptId()), "name", name);
    }
}
