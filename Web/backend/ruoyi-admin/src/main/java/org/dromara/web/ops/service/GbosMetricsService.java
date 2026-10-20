package org.dromara.web.ops.service;

import org.dromara.common.core.exception.ServiceException;
import org.dromara.common.json.utils.JsonUtils;
import org.dromara.web.ops.domain.SiteMetrics;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import com.fasterxml.jackson.databind.JsonNode;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;

@Service
public class GbosMetricsService {
    private final String key;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).followRedirects(HttpClient.Redirect.NEVER).build();
    public GbosMetricsService(@Value("${VIO_GBOS_METRICS_TOKEN:}") String key) { this.key = key; }
    public SiteMetrics snapshot() {
        if (key.length() < 32) throw new ServiceException("G-BOS指标通道尚未配置");
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:8081/ops/metrics"))
                .timeout(Duration.ofSeconds(3)).header("X-Site-Metrics-Key", key).GET().build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200 || response.body().length() > 8192) throw new IllegalStateException();
            JsonNode body = JsonUtils.getObjectMapper().readTree(response.body());
            if (body.path("code").asInt() != 200) throw new IllegalStateException();
            SiteMetrics metrics = JsonUtils.getObjectMapper().treeToValue(body.path("data"), SiteMetrics.class);
            if (!"gbos".equals(metrics.siteId())) throw new IllegalStateException();
            return metrics;
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new ServiceException("G-BOS指标暂不可用"); }
        catch (Exception e) { throw new ServiceException("G-BOS指标暂不可用"); }
    }
}
