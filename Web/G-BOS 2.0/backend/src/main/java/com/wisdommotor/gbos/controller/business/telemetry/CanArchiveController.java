package com.wisdommotor.gbos.controller.business.telemetry;

import cn.dev33.satoken.annotation.SaCheckPermission;
import cn.dev33.satoken.annotation.SaCheckRole;
import com.wisdommotor.gbos.common.core.constant.TenantConstants;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.mapper.business.telemetry.CanArchiveMapper.Segment;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;

@RestController
@RequestMapping("/gbos2/telemetry/can-archive")
@ConditionalOnProperty(name = "gbos.can-archive.enabled", havingValue = "true")
public class CanArchiveController {
    private final CanArchiveService archive;

    public CanArchiveController(CanArchiveService archive) {
        this.archive = archive;
    }

    public record Window(@NotBlank @Size(max = 36) String vehicleId, @NotBlank @Size(max = 36) String protocolId,
                         @NotNull Instant minute) {}

    @PostMapping("/query")
    @SaCheckPermission("gbos2:telemetry:read")
    public R<BusinessPageVo> query(@RequestBody BusinessQueryBo query) {
        return R.ok(archive.history(RequestIdentity.vehicleData(query.value("vehicleId")), query));
    }

    @PostMapping("/export")
    @SaCheckRole(TenantConstants.SUPER_ADMIN_ROLE_KEY)
    public R<Segment> export(@Valid @RequestBody Window window) {
        return R.ok(archive.archive(RequestIdentity.current(), window.vehicleId(), window.protocolId(), window.minute()));
    }

    @PostMapping("/prune-pilot")
    @SaCheckRole(TenantConstants.SUPER_ADMIN_ROLE_KEY)
    public R<Integer> prune(@Valid @RequestBody Window window) {
        return R.ok(archive.prunePilot(RequestIdentity.current(), window.vehicleId(), window.protocolId(), window.minute()));
    }
    @PostMapping("/prune-verified")
    @SaCheckRole(TenantConstants.SUPER_ADMIN_ROLE_KEY)
    public R<Integer> pruneVerified(@Valid @RequestBody Window window) {
        return R.ok(archive.pruneVerified(RequestIdentity.current(), window.vehicleId(), window.protocolId(), window.minute()));
    }

}
