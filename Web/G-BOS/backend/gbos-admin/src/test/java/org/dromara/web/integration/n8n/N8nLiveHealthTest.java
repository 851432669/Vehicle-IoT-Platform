package org.dromara.web.integration.n8n;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.dromara.web.integration.n8n.client.LegacyN8nClient;
import org.dromara.web.integration.n8n.config.N8nProperties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Explicit opt-in, read-only production-client probe. Never creates or submits a batch. */
@Tag("dev")
@EnabledIfEnvironmentVariable(named = "VIO_N8N_LIVE_HEALTHCHECK", matches = "true")
class N8nLiveHealthTest {
    @Test
    void existingLocalServicesRespondToTheRealAdapterHealthClient() {
        N8nProperties properties = new N8nProperties();
        LegacyN8nClient client = new LegacyN8nClient(properties, new ObjectMapper());
        try {
            assertTrue(client.healthy(properties.getIngestBaseUrl()), "Existing vcu-ingest is not ready");
            assertTrue(client.healthy(properties.getN8nBaseUrl()), "Existing n8n is not ready");
        } finally { client.close(); }
    }
}
