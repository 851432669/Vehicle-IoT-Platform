package com.wisdommotor.gbos.controller.business.accounts;

import cn.dev33.satoken.annotation.SaCheckLogin;
import cn.dev33.satoken.annotation.SaIgnore;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.common.core.utils.validation.ValidatorUtils;
import com.wisdommotor.gbos.common.encrypt.annotation.ApiEncrypt;
import com.wisdommotor.gbos.common.json.utils.JsonUtils;
import com.wisdommotor.gbos.common.ratelimiter.annotation.RateLimiter;
import com.wisdommotor.gbos.common.ratelimiter.enums.LimitType;
import com.wisdommotor.gbos.domain.business.accounts.AccountApplications.*;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.accounts.AccountApplicationService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
@Validated
public class AccountApplicationController {
    private final AccountApplicationService service;

    @SaIgnore
    @ApiEncrypt
    @RateLimiter(time = 60, count = 25, limitType = LimitType.IP)
    @PostMapping("/auth/account-applications")
    public R<Void> submit(@RequestBody String body) {
        Apply input = JsonUtils.parseObject(body, Apply.class);
        if (input == null) throw new BusinessFault("APPLICATION_INVALID", "请输入账号申请信息");
        ValidatorUtils.validate(input);
        service.submit(input);
        return R.ok();
    }

    @SaCheckLogin
    @GetMapping("/gbos2/account-applications")
    public R<Page> list(@RequestParam(defaultValue = "1") @Min(1) @Max(10000) int page,
                        @RequestParam(defaultValue = "20") @Min(1) @Max(100) int pageSize) {
        return R.ok(service.list(page, pageSize));
    }

    @SaCheckLogin
    @PostMapping("/gbos2/account-applications/{id}/{decision}")
    public R<Void> decide(@PathVariable UUID id, @PathVariable Decision decision) {
        service.decide(id, decision);
        return R.ok();
    }

    @SaIgnore
    @ApiEncrypt
    @RateLimiter(time = 60, count = 15, limitType = LimitType.IP)
    @PostMapping("/auth/account-recoveries")
    public R<Void> requestRecovery(@RequestBody String body) {
        Recover input = JsonUtils.parseObject(body, Recover.class);
        if (input == null) throw new BusinessFault("APPLICATION_INVALID", "请输入密码找回申请信息");
        ValidatorUtils.validate(input);
        service.requestRecovery(input);
        return R.ok();
    }

    @SaCheckLogin
    @GetMapping("/gbos2/account-recoveries")
    public R<Page> recoveries(@RequestParam(defaultValue = "1") @Min(1) @Max(10000) int page,
                              @RequestParam(defaultValue = "20") @Min(1) @Max(100) int pageSize) {
        return R.ok(service.listRecoveries(page, pageSize));
    }

    @SaCheckLogin
    @PostMapping("/gbos2/account-recoveries/{id}/{decision}")
    public R<Void> reviewRecovery(@PathVariable UUID id, @PathVariable Decision decision) {
        service.reviewRecovery(id, decision);
        return R.ok();
    }
}
