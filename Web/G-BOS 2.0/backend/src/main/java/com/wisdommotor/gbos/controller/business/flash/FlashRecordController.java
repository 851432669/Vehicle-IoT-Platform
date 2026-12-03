package com.wisdommotor.gbos.controller.business.flash;

import cn.dev33.satoken.annotation.SaCheckLogin;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.flash.FlashRecords.*;
import com.wisdommotor.gbos.service.business.flash.FlashRecordService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/** 使用 G-BOS 原生认证会话接收上位机摘要和提供网页查询。 */
@Validated
@RestController
@SaCheckLogin
@RequestMapping("/gbos2/flash-records")
public class FlashRecordController {
    private final FlashRecordService service;

    public FlashRecordController(FlashRecordService service) {
        this.service = service;
    }

    @GetMapping("/session")
    public R<Session> session() {
        return R.ok(service.session());
    }

    @PostMapping
    public R<Receipt> upload(@Valid @RequestBody Upload input) {
        return R.ok(service.save(input));
    }

    @GetMapping
    public R<Page> list(@RequestParam(defaultValue = "1") @Min(1) @Max(10_000) int page,
                        @RequestParam(defaultValue = "20") @Min(1) @Max(200) int pageSize,
                        @RequestParam(required = false) @Size(max = 64) String account,
                        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return R.ok(service.list(page, pageSize, account, from, to));
    }

    @GetMapping("/accounts")
    public R<List<String>> accounts() {
        return R.ok(service.accounts());
    }
}
