package com.wisdommotor.gbos.controller.business.alarm;

import com.wisdommotor.gbos.domain.business.alarm.bo.AlarmEventBo;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.web.bind.annotation.*;

/** 扩展报警和故障事实接口，兼容原有报警处置接口。 */
@RestController
@RequestMapping("/gbos2/events")
public class AlarmEventController {
    private final AlarmEventService service;

    /** 注入报警事实服务。 */
    public AlarmEventController(AlarmEventService service) {
        this.service = service;
    }

    /** 集成服务写入幂等来源事件。 */
    @PostMapping
    @SaCheckPermission("gbos2:integration:alarm")
    public R<String> ingest(@Valid @RequestBody AlarmEventBo input) {
        return R.ok("操作成功", service.ingest(RequestIdentity.current(), input));
    }

    /** 查询包含类型、等级和风险等完整列的报警。 */
    @PostMapping("/query")
    @SaCheckPermission("gbos2:alarm:list")
    public R<BusinessPageVo> query(@RequestBody BusinessQueryBo query) {
        return R.ok(service.query(RequestIdentity.vehicleData(query.value("vehicleId")), query));
    }

    /** 从事件标识读取告警证据。 */
    @GetMapping("/{id}")
    @SaCheckPermission("gbos2:alarm:list")
    public R<java.util.Map<String, Object>> detail(@PathVariable String id) {
        return R.ok(service.detail(RequestIdentity.vehicleData(), id));
    }
}
