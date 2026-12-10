package com.wisdommotor.gbos.controller.business.flash;

import cn.dev33.satoken.annotation.SaCheckLogin;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.*;
import com.wisdommotor.gbos.service.business.flash.FirmwareLibraryService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@Validated
@RestController
@SaCheckLogin
@RequestMapping("/gbos2/firmwares")
public class FirmwareLibraryController {
    private final FirmwareLibraryService service;

    public FirmwareLibraryController(FirmwareLibraryService service) {
        this.service = service;
    }

    @GetMapping
    public R<List<Entry>> list(@RequestParam(defaultValue = "false") boolean management,
                               @RequestParam(defaultValue = "1") @Min(1) @Max(100) int page) {
        return R.ok(service.list(management, page));
    }

    @PostMapping
    public R<Entry> upload(@Valid @RequestBody Upload input) {
        return R.ok(service.upload(input));
    }

    @PutMapping("/{id}/publication")
    public R<Void> publication(@PathVariable UUID id, @Valid @RequestBody Publication input) {
        service.setPublished(id, input.published());
        return R.ok();
    }

    @GetMapping("/{id}/file")
    public R<Download> download(@PathVariable UUID id) {
        return R.ok(service.download(id));
    }
}
