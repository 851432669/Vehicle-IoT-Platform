package org.dromara.web.ops;

import org.dromara.web.ops.controller.SiteMetricsController;
import org.dromara.web.ops.filter.SiteTrafficFilter;
import org.dromara.web.ops.service.SiteTrafficService;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import java.nio.charset.StandardCharsets;
import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
class SiteTrafficTest {
    @Test void countsBytesAndStatusWithoutRetainingBusinessContent() throws Exception {
        SiteTrafficService service = new SiteTrafficService();
        SiteTrafficFilter filter = new SiteTrafficFilter(service);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/vehicles/sensitive-marker");
        request.addHeader("Authorization", "private-marker");
        MockHttpServletResponse response = new MockHttpServletResponse();
        byte[] data = "仅用于本地测试的内容".getBytes(StandardCharsets.UTF_8);
        filter.doFilter(request, response, (r,s) -> { s.getOutputStream().write(data); });
        var snapshot = service.snapshot();
        assertEquals(1, snapshot.requests()); assertEquals(data.length, snapshot.responseBytes());
        assertEquals(1, snapshot.statuses2xx());
        assertFalse(snapshot.toString().contains("sensitive-marker")); assertFalse(snapshot.toString().contains("private-marker"));
        assertFalse(snapshot.toString().contains("仅用于"));
    }
    @Test void excludesMetricsReadsFromTrafficCounters() throws Exception {
        SiteTrafficService service = new SiteTrafficService();
        new SiteTrafficFilter(service).doFilter(new MockHttpServletRequest("GET", "/ops/metrics"), new MockHttpServletResponse(), (r,s) -> s.getOutputStream().write(1));
        assertEquals(0, service.snapshot().requests());
    }
    @Test void rejectsMissingWrongAndUnconfiguredMetricsCredentials() {
        String key = "local-test-only-metrics-key-0123456789";
        SiteMetricsController controller = new SiteMetricsController(new SiteTrafficService(), key, "separate-ingest-test-key-0123456789");
        assertEquals(403, controller.metrics(null).getStatusCode().value());
        assertEquals(403, controller.metrics("wrong").getStatusCode().value());
        assertEquals(403, new SiteMetricsController(new SiteTrafficService(), "", "").metrics("").getStatusCode().value());
        assertEquals(200, controller.metrics(key).getStatusCode().value());
    }
}
