package org.dromara.web.ops.controller;

import cn.dev33.satoken.annotation.SaIgnore;
import org.dromara.common.core.domain.R;
import org.dromara.web.ops.domain.SiteMetrics;
import org.dromara.web.ops.domain.TrafficSample;
import jakarta.validation.Valid;
import org.dromara.web.ops.service.SiteTrafficService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@SaIgnore
@RestController
@RequestMapping("/ops")
public class SiteMetricsController {
    private final SiteTrafficService traffic;
    private final String key;
    private final String ingestKey;
    public SiteMetricsController(SiteTrafficService traffic, @Value("${GBOS_METRICS_TOKEN:}") String key, @Value("${GBOS_TRAFFIC_INGEST_TOKEN:}") String ingestKey) { this.traffic = traffic; this.key = key; this.ingestKey = ingestKey; }
    @PostMapping("/traffic")
    public ResponseEntity<R<Void>> collect(@RequestHeader(value="X-Traffic-Ingest-Key",required=false) String supplied, @Valid @RequestBody TrafficSample sample) {
        if (ingestKey.length() < 32 || supplied == null || !MessageDigest.isEqual(ingestKey.getBytes(StandardCharsets.UTF_8), supplied.getBytes(StandardCharsets.UTF_8))) return ResponseEntity.status(403).body(R.fail("采集凭据无效"));
        traffic.recordFrontend(sample.status(), sample.responseBytes(), sample.elapsedNanos());
        return ResponseEntity.ok(R.ok());
    }
    @GetMapping("/metrics")
    public ResponseEntity<R<SiteMetrics>> metrics(@RequestHeader(value="X-Site-Metrics-Key", required=false) String supplied) {
        if (key.length() < 32 || supplied == null || !MessageDigest.isEqual(key.getBytes(StandardCharsets.UTF_8), supplied.getBytes(StandardCharsets.UTF_8))) {
            return ResponseEntity.status(403).body(R.fail("指标凭据无效"));
        }
        return ResponseEntity.ok(R.ok(traffic.snapshot()));
    }
}
