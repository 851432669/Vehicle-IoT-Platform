package com.wisdommotor.gbos.controller.business.maintenance;

import cn.dev33.satoken.annotation.SaCheckPermission;
import cn.dev33.satoken.stp.StpUtil;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.common.log.annotation.Log;
import com.wisdommotor.gbos.common.log.enums.BusinessType;
import com.wisdommotor.gbos.domain.business.maintenance.vo.RepairWorkOrders.*;
import com.wisdommotor.gbos.service.business.maintenance.RepairWorkOrderService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import io.micrometer.core.instrument.Metrics;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

@RestController
@RequestMapping("/gbos2/repair-orders")
public class RepairWorkOrderController {
    private static final String READ = "gbos2:workorder:read";
    private static final String DISPATCH = "gbos2:workorder:dispatch";
    private static final String REPAIR = "gbos2:workorder:repair";
    private static final String REVIEW = "gbos2:workorder:review";
    private static final String SCOPE = "gbos2:workorder:scope";
    private final RepairWorkOrderService service;

    public record Dispatch(String alarmId, String subsystem, String account, String instruction, boolean reviewed) {}
    public record Repair(long expectedVersion, String result) {}
    public record Review(long expectedVersion, boolean close, String conclusion) {}
    public record ScopeChange(String account, String vehicleId, boolean enabled) {}

    public RepairWorkOrderController(RepairWorkOrderService service) {
        this.service = service;
    }

    @GetMapping("/candidates")
    @SaCheckPermission({READ, DISPATCH})
    public R<List<Candidate>> candidates() {
        return record("candidates", () -> service.candidates(RequestIdentity.current(), manage()));
    }

    @GetMapping("/evidence/{alarmId}")
    @SaCheckPermission({READ, DISPATCH})
    public R<Evidence> evidence(@PathVariable String alarmId, @RequestParam(defaultValue = "") String subsystem) {
        return record("alarm_evidence", () -> service.evidence(RequestIdentity.current(), manage(), alarmId, subsystem));
    }

    @GetMapping
    @SaCheckPermission(READ)
    public R<OrderPage> list(@RequestParam(defaultValue = "") String state, @RequestParam(defaultValue = "1") int page) {
        return record("list", () -> service.list(RequestIdentity.current(), manage(), state, page));
    }

    @GetMapping("/{id}")
    @SaCheckPermission(READ)
    public R<Detail> detail(@PathVariable String id) {
        return record("detail", () -> service.detail(RequestIdentity.current(), manage(), id));
    }

    @GetMapping("/{id}/evidence")
    @SaCheckPermission(READ)
    public R<Evidence> orderEvidence(@PathVariable String id) {
        return record("order_evidence", () -> service.orderEvidence(RequestIdentity.current(), manage(), id));
    }

    @PostMapping
    @SaCheckPermission({READ, DISPATCH})
    public R<Detail> dispatch(@RequestBody Dispatch input) {
        return record("dispatch", () -> service.dispatch(RequestIdentity.current(), manage(),
                input.alarmId(), input.subsystem(), input.account(), input.instruction(), input.reviewed()));
    }

    @PostMapping("/{id}/repair")
    @SaCheckPermission({READ, REPAIR})
    public R<Detail> repair(@PathVariable String id, @RequestBody Repair input) {
        return record("repair", () -> service.recordRepair(RequestIdentity.current(), manage(),
                id, input.expectedVersion(), input.result()));
    }

    @GetMapping("/{id}/review")
    @SaCheckPermission({READ, REVIEW})
    public R<Check> reviewEvidence(@PathVariable String id) {
        return record("review_evidence", () -> service.reviewEvidence(RequestIdentity.current(), manage(), id));
    }

    @PostMapping("/{id}/review")
    @SaCheckPermission({READ, REVIEW})
    public R<Detail> review(@PathVariable String id, @RequestBody Review input) {
        return record("review", () -> service.review(RequestIdentity.current(), manage(),
                id, input.expectedVersion(), input.close(), input.conclusion()));
    }

    @GetMapping("/scope")
    @SaCheckPermission({READ, SCOPE})
    public R<List<Grant>> grants(@RequestParam String account) {
        return record("scope_read", () -> service.grants(RequestIdentity.current(), account));
    }

    @PostMapping("/scope")
    @SaCheckPermission({READ, SCOPE})
    @Log(title = "维修工单车辆授权", businessType = BusinessType.GRANT)
    public R<List<Grant>> changeScope(@RequestBody ScopeChange input) {
        return record("scope_write", () -> service.grant(RequestIdentity.current(), input.account(),
                input.vehicleId(), input.enabled()));
    }

    private boolean manage() {
        return StpUtil.hasPermission(SCOPE);
    }

    private <T> R<T> record(String operation, Supplier<T> action) {
        long started = System.nanoTime();
        String result = "failure";
        try {
            R<T> response = R.ok(action.get());
            result = "success";
            return response;
        } catch (com.wisdommotor.gbos.domain.business.support.BusinessFault denied) {
            result = "rejected";
            throw denied;
        } finally {
            Metrics.timer("gbos.repair.workflow", "step", operation, "result", result)
                    .record(System.nanoTime() - started, TimeUnit.NANOSECONDS);
        }
    }
}
