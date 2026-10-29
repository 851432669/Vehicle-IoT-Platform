package org.dromara.gbos2.controller;
import cn.dev33.satoken.annotation.SaCheckPermission;
import jakarta.validation.Valid;
import org.dromara.common.core.domain.R;
import org.dromara.gbos2.domain.bo.HandleAlarmBo;
import org.dromara.gbos2.domain.vo.AlarmVo;
import org.dromara.gbos2.service.*;
import org.springframework.web.bind.annotation.*;
/** 报警MVC入口只负责HTTP、校验、权限和响应，不访问Mapper。 */
@RestController @RequestMapping("/gbos2/alarms")
public class AlarmController {
    private final AlarmService service;
    public AlarmController(AlarmService service) { this.service=service; }
    /** 查询授权报警详情。 */
    @GetMapping("/{id}") @SaCheckPermission("gbos2:alarm:query")
    public R<AlarmVo> detail(@PathVariable String id) { return R.ok(service.detail(RequestIdentity.current(),id)); }
    /** 按版本提交人工处置。 */
    @PostMapping("/{id}/handling") @SaCheckPermission("gbos2:alarm:handle")
    public R<AlarmVo> handle(@PathVariable String id,@Valid @RequestBody HandleAlarmBo input) { return R.ok(service.handle(RequestIdentity.current(),id,input)); }
}
