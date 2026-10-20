package org.dromara.web.simulation.controller;

import cn.dev33.satoken.annotation.SaCheckPermission;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import org.dromara.common.core.domain.R;
import org.dromara.web.simulation.domain.bo.SimulationActionBo;
import org.dromara.web.simulation.domain.vo.SimulationSnapshotVo;
import org.dromara.web.simulation.service.SimulationService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/gbos/simulation")
@ConditionalOnProperty(name = "gbos.demo.enabled", havingValue = "true")
public class SimulationController {
    private final SimulationService service;

    public SimulationController(SimulationService service) {
        this.service = service;
    }

    @GetMapping
    @SaCheckPermission("gbos:simulation:read")
    public R<SimulationSnapshotVo> snapshot() {
        return R.ok(service.view());
    }

    @PostMapping("/{resource}")
    @SaCheckPermission("gbos:simulation:write")
    public R<ObjectNode> create(@PathVariable String resource, @RequestBody ObjectNode row) {
        return R.ok(service.save(resource, null, row));
    }

    @PutMapping("/{resource}/{id}")
    @SaCheckPermission("gbos:simulation:write")
    public R<ObjectNode> update(@PathVariable String resource, @PathVariable String id, @RequestBody ObjectNode row) {
        return R.ok(service.save(resource, id, row));
    }

    @DeleteMapping("/{resource}/{id}")
    @SaCheckPermission("gbos:simulation:write")
    public R<Void> delete(@PathVariable String resource, @PathVariable String id) {
        service.delete(resource, id);
        return R.ok();
    }

    @PostMapping("/actions")
    @SaCheckPermission("gbos:simulation:write")
    public R<ObjectNode> action(@Valid @RequestBody SimulationActionBo action) {
        return R.ok(service.action(action.action(), action.id()));
    }
}
