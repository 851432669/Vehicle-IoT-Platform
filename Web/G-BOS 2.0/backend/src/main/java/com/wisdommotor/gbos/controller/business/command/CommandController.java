package com.wisdommotor.gbos.controller.business.command;

import com.wisdommotor.gbos.domain.business.command.bo.CommandReceiptBo;
import com.wisdommotor.gbos.domain.business.command.bo.QueueCommandBo;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.service.business.command.CommandService;
import com.wisdommotor.gbos.service.business.protocol.ProtocolLogService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/** 设备命令排队与独立网关消费接口，不在HTTP线程等待设备。 */
@RestController
@RequestMapping("/gbos2/commands")
public class CommandController {
    private final CommandService service;
    private final ProtocolLogService logs;

    /** 业务命令与不可变日志分别由各自服务处理。 */
    public CommandController(CommandService service, ProtocolLogService logs) {
        this.service = service;
        this.logs = logs;
    }

    /** 用户确认后创建幂等命令批次。 */
    @PostMapping
    @SaCheckPermission("gbos2:command:write")
    public R<List<Map<String, Object>>> queue(@Valid @RequestBody QueueCommandBo input) {
        return R.ok(service.queue(RequestIdentity.current(), input));
    }

    /** 查询命令日志或消息历史。 */
    @PostMapping("/query")
    @SaCheckPermission("gbos2:command:read")
    public R<BusinessPageVo> query(
            @RequestBody BusinessQueryBo query, @RequestParam(defaultValue = "") String type) {
        return R.ok(service.query(RequestIdentity.current(), type, query));
    }

    /** 协议版本变更日志来自真实操作，不由前端拼接。 */
    @PostMapping("/version-log/query")
    @SaCheckPermission("gbos2:protocol:read")
    public R<BusinessPageVo> versions(@RequestBody BusinessQueryBo query) {
        return R.ok(logs.query(RequestIdentity.current(), "PROTOCOL", query));
    }

    /** 领取权限只授予网关服务账号。 */
    @PostMapping("/claim")
    @SaCheckPermission("gbos2:integration:command")
    public R<List<Map<String, Object>>> claim(@RequestParam(defaultValue = "20") int limit) {
        return R.ok(service.claim(RequestIdentity.current(), limit));
    }

    /** 接收网关发送状态和设备执行回执。 */
    @PostMapping("/{id}/receipt")
    @SaCheckPermission("gbos2:integration:command")
    public R<Map<String, Object>> receipt(
            @PathVariable String id, @Valid @RequestBody CommandReceiptBo input) {
        return R.ok(service.receipt(RequestIdentity.current(), id, input));
    }

    /** 取消未领取命令，同样需要当前版本。 */
    @PostMapping("/{id}/cancel")
    @SaCheckPermission("gbos2:command:write")
    public R<Void> cancel(@PathVariable String id, @RequestParam long expectedVersion) {
        service.cancel(RequestIdentity.current(), id, expectedVersion);
        return R.ok();
    }
}
