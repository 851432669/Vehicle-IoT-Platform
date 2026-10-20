package org.dromara.web.integration.n8n;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.yaml.snakeyaml.Yaml;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
class N8nConfigurationTest {
    @Test
    void filteredApplicationYamlKeepsUserPasswordPolicyAsAMapping() throws Exception {
        // Compilation alone does not parse YAML; this catches the previous scalar replacement bug.
        try (var stream = new ClassPathResource("application.yml").getInputStream()) {
            boolean foundPolicy = false;
            // Spring supports the upstream file's multiple YAML documents; parse all of them.
            for (Object document : new Yaml().loadAll(stream)) {
                Map<?, ?> root = assertInstanceOf(Map.class, document);
                if (root.containsKey("user")) {
                    Map<?, ?> user = assertInstanceOf(Map.class, root.get("user"));
                    Map<?, ?> policy = assertInstanceOf(Map.class, user.get("password"));
                    assertTrue(policy.containsKey("maxRetryCount"));
                    assertTrue(policy.containsKey("lockTime"));
                    assertInstanceOf(Map.class, ((Map<?, ?>) root.get("integration")).get("n8n"));
                    foundPolicy = true;
                }
            }
            assertTrue(foundPolicy);
        }
    }
}
