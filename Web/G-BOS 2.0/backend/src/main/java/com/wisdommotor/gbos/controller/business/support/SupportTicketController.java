package com.wisdommotor.gbos.controller.business.support;

import cn.dev33.satoken.annotation.SaCheckLogin;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.SupportTickets.*;
import com.wisdommotor.gbos.service.business.support.SupportTicketService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;
import java.time.LocalDate;
import java.util.List;

@RestController
@SaCheckLogin
@RequiredArgsConstructor
@Validated
public class SupportTicketController {
    private static final String OWNER = "/gbos2/support-tickets";
    private static final String DESK = "/gbos2/admin/support-tickets";
    private final SupportTicketService service;

    @PostMapping(OWNER)
    public R<Ticket> create(@Valid @RequestBody Create input) { return R.ok(service.create(input)); }

    @GetMapping(OWNER)
    public R<Page> mine(@RequestParam(defaultValue="1") @Min(1) @Max(10000) int page,
                        @RequestParam(defaultValue="20") @Min(1) @Max(100) int size) {
        return R.ok(service.list(false, page, size));
    }

    @GetMapping(OWNER + "/unread-count")
    public R<Unread> unread() { return R.ok(service.unread()); }

    @PostMapping(OWNER + "/{id}/read")
    public R<Ticket> read(@PathVariable UUID id) { return R.ok(service.read(id)); }

    @GetMapping(DESK)
    public R<Page> inbox(@RequestParam(defaultValue="1") @Min(1) @Max(10000) int page,
                         @RequestParam(defaultValue="20") @Min(1) @Max(100) int size,
                         @RequestParam(required=false) @Size(max=64) String account,
                         @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate from,
                         @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate to) {
        return R.ok(service.inbox(page, size, account, from, to));
    }

    @GetMapping(DESK + "/accounts")
    public R<List<String>> accounts() { return R.ok(service.accounts()); }

    @GetMapping(DESK + "/{id}")
    public R<Ticket> detail(@PathVariable UUID id) { return R.ok(service.detail(id)); }

    @PostMapping(DESK + "/{id}/replies")
    public R<Ticket> reply(@PathVariable UUID id, @Valid @RequestBody Answer input) {
        return R.ok(service.reply(id, input));
    }
}
