package org.dromara.web.integration.n8n.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import java.time.Duration;

/** Temporary legacy integration; execution is separately opt-in. */
@Data
@ConfigurationProperties(prefix = "integration.n8n")
public class N8nProperties {
    private boolean enabled;
    private boolean executionEnabled;
    private String boundTenantId = "";
    private String ingestBaseUrl = "http://127.0.0.1:8766";
    private String n8nBaseUrl = "http://127.0.0.1:5678";
    private Duration connectTimeout = Duration.ofSeconds(3);
    private Duration requestTimeout = Duration.ofSeconds(35);
    private Duration ownershipTtl = Duration.ofHours(24);
    private int maxFiles = 150;
    private int maxZipBytes = 10 * 1024 * 1024;
}
