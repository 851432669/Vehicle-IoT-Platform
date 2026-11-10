package com.wisdommotor.gbos.controller.business.alarm;

import com.wisdommotor.gbos.service.business.alarm.AlarmService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.alarm.Alarm;
import com.wisdommotor.gbos.domain.business.alarm.bo.HandleAlarmBo;
import com.wisdommotor.gbos.domain.business.alarm.vo.AlarmPageVo;
import com.wisdommotor.gbos.domain.business.alarm.vo.AlarmVo;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;

/** 报警MVC入口只负责HTTP、校验、权限和响应，不访问Mapper。 */
@RestController
@RequestMapping("/gbos2/alarms")
public class AlarmController {
    /** 自动处置入口只授予集成账号，普通用户无法伪装自动处理来源。 */
    @PostMapping("/{id}/automatic-handling")
    @SaCheckPermission("gbos2:integration:alarm")
    public R<AlarmVo> automatic(@PathVariable String id, @Valid @RequestBody HandleAlarmBo input) {
        return R.ok(service.handleAutomatic(RequestIdentity.current(), id, input));
    }

    private final AlarmService service;

    /** 注入报警业务服务，控制器仅负责HTTP边界。 */
    public AlarmController(AlarmService service) {
        this.service = service;
    }

    /** 按日期区间、车辆和处理状态查询授权报警分页。 */
    @GetMapping
    @SaCheckPermission("gbos2:alarm:list")
    public R<AlarmPageVo> search(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(defaultValue = "") String vehicleId,
            @RequestParam(required = false) Alarm.Handling handleState,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant to) {
        return R.ok(
                service.search(
                        RequestIdentity.current(),
                        page,
                        pageSize,
                        vehicleId,
                        handleState,
                        from,
                        to));
    }

    /** 查询授权报警详情。 */
    @GetMapping("/{id}")
    @SaCheckPermission("gbos2:alarm:query")
    public R<AlarmVo> detail(@PathVariable String id) {
        return R.ok(service.detail(RequestIdentity.current(), id));
    }

    /** 按版本提交人工处置。 */
    @PostMapping("/{id}/handling")
    @SaCheckPermission("gbos2:alarm:handle")
    public R<AlarmVo> handle(@PathVariable String id, @Valid @RequestBody HandleAlarmBo input) {
        return R.ok(service.handle(RequestIdentity.current(), id, input));
    }
}
