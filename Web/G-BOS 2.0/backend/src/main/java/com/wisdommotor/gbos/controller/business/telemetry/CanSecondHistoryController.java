package com.wisdommotor.gbos.controller.business.telemetry;

import cn.dev33.satoken.annotation.SaCheckRole;
import com.wisdommotor.gbos.common.core.constant.TenantConstants;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanSecondPipeline;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanSecondPipeline.LegacyArchiveResult;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

@RestController
@RequestMapping("/gbos2/telemetry/can-archive")
@ConditionalOnProperty(name = {"gbos.can-archive.enabled", "gbos.can-seconds.enabled"}, havingValue = "true")
public class CanSecondHistoryController {
    private final CanSecondPipeline seconds;

    public CanSecondHistoryController(CanSecondPipeline seconds) {
        this.seconds = seconds;
    }

    public record LegacyWindow(@NotBlank @Size(max = 64) String system, @NotBlank @Size(max = 36) String vehicleId,
                               @NotNull Instant minute, boolean prune) {}

    @PostMapping("/backfill-signals")
    @SaCheckRole(TenantConstants.SUPER_ADMIN_ROLE_KEY)
    public R<LegacyArchiveResult> backfill(@Valid @RequestBody LegacyWindow request) {
        return R.ok(seconds.archiveLegacy(RequestIdentity.current(), request.system(), request.vehicleId(),
                request.minute(), request.prune()));
    }
}
