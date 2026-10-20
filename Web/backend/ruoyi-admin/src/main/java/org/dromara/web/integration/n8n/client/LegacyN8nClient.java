package org.dromara.web.integration.n8n.client;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import org.dromara.common.core.exception.ServiceException;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.springframework.stereotype.Component;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.Proxy;
import java.net.ProxySelector;
import java.net.SocketAddress;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Adapter for the inspected disk-v1 ingest protocol. No n8n admin API or retries. */
@Component
public class LegacyN8nClient {
    private final N8nProperties properties;
    private final ObjectMapper mapper;
    private final HttpClient http;

    public LegacyN8nClient(N8nProperties properties, ObjectMapper mapper) {
        this.properties = properties;
        this.mapper = mapper;
        this.http = HttpClient.newBuilder().connectTimeout(timeout(properties.getConnectTimeout()))
            .version(HttpClient.Version.HTTP_1_1).proxy(localServiceProxySelector())
            .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    public boolean healthy(String baseUrl) {
        try { return "ok".equals(call(baseUrl, "GET", "/healthz", new byte[0], 200).path("status").asText()); }
        catch (ServiceException e) { return false; }
    }

    public String create(int count) {
        try {
            JsonNode response = call(properties.getIngestBaseUrl(), "POST", "/api/batches",
                mapper.writeValueAsBytes(Map.of("count", count)), 201);
            String batchId = response.path("batch_id").asText();
            if (!batchId.matches("[0-9a-f]{32}")) throw new ServiceException("旧上传服务返回无效批次标识", 502);
            return batchId;
        } catch (IOException e) { throw new ServiceException("无法编码批次请求", 500); }
    }

    public void upload(String batchId, int index, String name, byte[] bytes) {
        String route = "/api/batches/" + batchId + "/files/" + index + "?name="
            + URLEncoder.encode(name, StandardCharsets.UTF_8);
        JsonNode response = call(properties.getIngestBaseUrl(), "PUT", route, bytes, 201);
        if (response.path("index").asInt(-1) != index || response.path("size").asLong(-1) != bytes.length) {
            throw new ServiceException("旧上传服务返回不匹配的文件回执", 502);
        }
    }

    public void start(String batchId, int count) {
        JsonNode response = call(properties.getIngestBaseUrl(), "POST", "/api/batches/" + batchId + "/start", new byte[0], 202);
        if (!batchId.equals(response.path("batch_id").asText()) || response.path("count").asInt(-1) != count
            || !"submitted".equals(response.path("status").asText())) {
            throw new ServiceException("旧上传服务返回无效提交回执，需人工核查执行状态", 502);
        }
    }

    private JsonNode call(String baseUrl, String method, String route, byte[] bytes, int expectedStatus) {
        URI base;
        try {
            base = URI.create(baseUrl);
            if (!("http".equals(base.getScheme()) || "https".equals(base.getScheme())) || base.getHost() == null
                || base.getUserInfo() != null || base.getQuery() != null || base.getFragment() != null
                || !(base.getPath().isEmpty() || "/".equals(base.getPath()))) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new ServiceException("n8n 接入地址配置无效", 503);
        }
        HttpRequest request = HttpRequest.newBuilder(base.resolve(route)).timeout(timeout(properties.getRequestTimeout()))
            .header("Content-Type", "PUT".equals(method) ? "application/zip" : "application/json")
            .method(method, bytes.length == 0 ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofByteArray(bytes)).build();
        var future = http.sendAsync(request, info -> new LimitedBodySubscriber(64 * 1024));
        try {
            HttpResponse<byte[]> response = future.get(timeout(properties.getRequestTimeout()).toMillis(), TimeUnit.MILLISECONDS);
            if (response.statusCode() != expectedStatus) {
                // Do not expose URLs, legacy error bodies, mail recipients or model responses.
                throw new ServiceException("旧工作流服务拒绝请求（状态 " + response.statusCode() + "），未自动重试", 502);
            }
            JsonNode result = mapper.readTree(response.body());
            if (result == null || !result.isObject()) throw new ServiceException("旧服务返回无效 JSON 回执", 502);
            return result;
        } catch (TimeoutException e) {
            future.cancel(true);
            throw new ServiceException("旧工作流调用超时，结果可能未知，请核查后再操作", 504);
        } catch (InterruptedException e) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new ServiceException("旧工作流调用被中断，请核查执行状态", 503);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof java.net.http.HttpTimeoutException) {
                throw new ServiceException("旧工作流调用超时，结果可能未知，请核查后再操作", 504);
            }
            throw new ServiceException("旧工作流服务不可达或回执无效，未自动重试", 502);
        } catch (IOException e) {
            throw new ServiceException("旧工作流服务不可达或回执无效，未自动重试", 502);
        }
    }

    private Duration timeout(Duration value) {
        if (value == null || value.isNegative() || value.isZero() || value.compareTo(Duration.ofMinutes(5)) > 0) {
            throw new ServiceException("n8n 超时配置必须大于零且不超过五分钟", 503);
        }
        return value;
    }

    private ProxySelector localServiceProxySelector() {
        ProxySelector inherited = ProxySelector.getDefault();
        return new ProxySelector() {
            @Override public List<Proxy> select(URI uri) {
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equalsIgnoreCase(host)
                    || "::1".equals(host) || "[::1]".equals(host) || inherited == null) {
                    return List.of(Proxy.NO_PROXY);
                }
                return inherited.select(uri);
            }
            @Override public void connectFailed(URI uri, SocketAddress address, IOException error) {
                if (inherited != null) inherited.connectFailed(uri, address, error);
            }
        };
    }

    @PreDestroy
    public void close() { http.shutdownNow(); }
}
