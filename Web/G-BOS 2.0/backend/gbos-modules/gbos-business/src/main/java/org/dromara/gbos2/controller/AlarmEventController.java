package org.dromara.gbos2.controller;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;

import org.dromara.common.core.domain.R;
import org.dromara.gbos2.domain.bo.*;
import org.dromara.gbos2.domain.vo.BusinessPageVo;
import org.dromara.gbos2.service.*;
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
        return R.ok(service.query(RequestIdentity.current(), query));
    }
}
