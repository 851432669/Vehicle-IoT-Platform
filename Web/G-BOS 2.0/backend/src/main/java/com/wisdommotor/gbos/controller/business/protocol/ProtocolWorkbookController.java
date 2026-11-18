package com.wisdommotor.gbos.controller.business.protocol;

import cn.dev33.satoken.annotation.SaCheckPermission;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.protocol.bo.ProtocolWorkbookBo;
import com.wisdommotor.gbos.service.business.protocol.ProtocolWorkbookService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

/** 两份原始工作簿一次提交，仍由当前身份限定组织与租户。 */
@RestController
@RequestMapping("/gbos2/protocols")
public class ProtocolWorkbookController {
    private final ProtocolWorkbookService service;
    public ProtocolWorkbookController(ProtocolWorkbookService service) {this.service=service;}
    @PostMapping("/workbooks/import")
    @SaCheckPermission("gbos2:protocol:write")
    public R<Map<String,Object>> importWorkbooks(@Valid @RequestBody ProtocolWorkbookBo input) {
        return R.ok(service.importWorkbooks(RequestIdentity.current(),input));
    }
}
