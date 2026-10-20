package org.dromara.web.ops.controller;

import cn.dev33.satoken.annotation.SaCheckPermission;
import org.dromara.common.core.domain.R;
import org.dromara.web.ops.domain.SiteMetrics;
import org.dromara.web.ops.service.GbosMetricsService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/ops/sites")
public class GbosMetricsController {
    private final GbosMetricsService metrics;
    public GbosMetricsController(GbosMetricsService metrics) { this.metrics = metrics; }
    @SaCheckPermission("ops:site:view")
    @GetMapping("/gbos")
    public R<SiteMetrics> snapshot() { return R.ok(metrics.snapshot()); }
}
