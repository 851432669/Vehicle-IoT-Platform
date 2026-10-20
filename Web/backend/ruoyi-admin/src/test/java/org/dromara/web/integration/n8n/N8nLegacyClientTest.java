package org.dromara.web.integration.n8n;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.dromara.common.core.exception.ServiceException;
import org.dromara.web.integration.n8n.client.LegacyN8nClient;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.junit.jupiter.api.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;

/** Real loopback HTTP tests only; never hit the old n8n stack. */
@Tag("dev")
class N8nLegacyClientTest {
    private static final String BATCH = "0123456789abcdef0123456789abcdef";
    private HttpServer server;
    private ExecutorService executor;
    private LegacyN8nClient client;
    private N8nProperties properties;
    private final AtomicInteger requests = new AtomicInteger();
    private final AtomicReference<String> method = new AtomicReference<>();
    private final AtomicReference<String> uri = new AtomicReference<>();
    private final AtomicReference<byte[]> requestBody = new AtomicReference<>();
    private volatile int status = 201;
    private volatile String response = "{\"batch_id\":\"" + BATCH + "\"}";
    private volatile long delayMillis;

    @BeforeEach
    void setup() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        executor = Executors.newCachedThreadPool();
        server.setExecutor(executor);
        server.createContext("/", exchange -> {
            requests.incrementAndGet();
            method.set(exchange.getRequestMethod());
            uri.set(exchange.getRequestURI().toString());
            requestBody.set(exchange.getRequestBody().readAllBytes());
            try {
                if (delayMillis > 0) Thread.sleep(delayMillis);
                byte[] body = response.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, body.length);
                exchange.getResponseBody().write(body);
            } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            finally { exchange.close(); }
        });
        server.start();
        properties = new N8nProperties();
        properties.setIngestBaseUrl("http://127.0.0.1:" + server.getAddress().getPort());
        properties.setRequestTimeout(Duration.ofSeconds(3));
        client = new LegacyN8nClient(properties, new ObjectMapper());
    }

    @AfterEach
    void cleanup() {
        client.close();
        server.stop(0);
        executor.shutdownNow();
    }

    @Test
    void createUsesLegacyCountAndBatchIdContract() throws Exception {
        assertEquals(BATCH, client.create(3));
        assertEquals("POST", method.get());
        assertEquals("/api/batches", uri.get());
        assertEquals(3, new ObjectMapper().readTree(requestBody.get()).path("count").asInt());
    }

    @Test
    void uploadUsesRawZipPutAndEncodedFilename() {
        byte[] zip = {80,75,3,4,0,1};
        response = "{\"index\":0,\"size\":6}";
        client.upload(BATCH, 0, "车辆.zip", zip);
        assertEquals("PUT", method.get());
        assertEquals("/api/batches/" + BATCH + "/files/0?name=%E8%BD%A6%E8%BE%86.zip", uri.get());
        assertArrayEquals(zip, requestBody.get());
    }

    @Test
    void startAcceptsOnlySubmittedReceiptNotCompletedClaims() {
        status = 202;
        response = "{\"batch_id\":\"" + BATCH + "\",\"count\":2,\"status\":\"submitted\"}";
        client.start(BATCH, 2);
        assertEquals("/api/batches/" + BATCH + "/start", uri.get());
        assertEquals("POST", method.get());
    }

    @Test
    void upstreamFailureDoesNotExposeBodiesOrRetry() {
        status = 500;
        response = "{\"error\":\"private-fixture-detail\"}";
        ServiceException error = assertThrows(ServiceException.class, () -> client.create(1));
        assertEquals(502, error.getCode());
        assertFalse(error.getMessage().contains("private-fixture-detail"));
        assertEquals(1, requests.get());
    }

    @Test
    void malformedReceiptCannotBeRegisteredAsABatch() {
        response = "{\"batch_id\":\"../different\"}";
        assertThrows(ServiceException.class, () -> client.create(1));
        response = "[]";
        assertThrows(ServiceException.class, () -> client.create(1));
    }

    @Test
    void oversizedJsonReceiptIsBounded() {
        response = "{\"padding\":\"" + "x".repeat(70 * 1024) + "\"}";
        assertEquals(502, assertThrows(ServiceException.class, () -> client.create(1)).getCode());
    }

    @Test
    void stalledRequestTimesOutWithoutAutomaticRetry() {
        properties.setRequestTimeout(Duration.ofMillis(200));
        delayMillis = 1000;
        ServiceException error = assertThrows(ServiceException.class, () -> client.create(1));
        assertEquals(504, error.getCode());
        assertEquals(1, requests.get());
    }

    @Test
    void redirectIsNeverFollowed() {
        status = 302;
        assertThrows(ServiceException.class, () -> client.create(1));
        assertEquals(1, requests.get());
    }
}
