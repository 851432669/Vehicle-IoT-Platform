package org.dromara.web.configuration;

import org.dromara.common.social.config.properties.SocialProperties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;
import org.yaml.snakeyaml.Yaml;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
class PlatformConfigurationTest {
    @Test
    void bothProfilesDisableUnconfiguredExternalClientsAndProviders() throws Exception {
        for (String profile : List.of("dev", "prod")) {
            List<Map<?, ?>> documents = documents("application-" + profile + ".yml");
            Map<?, ?> monitor = section(documents, "spring.boot.admin.client");
            assertEquals(false, monitor.get("enabled"), profile);
            assertEquals(false, section(documents, "snail-job").get("enabled"), profile);
            assertEquals(false, section(documents, "mail").get("enabled"), profile);
            assertTrue(((Map<?, ?>) section(documents, "sms").get("blends")).isEmpty(), profile);
            assertTrue(((Map<?, ?>) section(documents, "justauth").get("type")).isEmpty(), profile);
            assertEquals("${VIO_MONITOR_PASSWORD:}", monitor.get("password"));
            assertEquals("${VIO_SNAIL_JOB_TOKEN:}", section(documents, "snail-job").get("token"));
        }
    }

    @Test
    void emptySocialProviderConfigurationBindsToUsableMapAndStillAllowsOwnProvider() throws Exception {
        MockEnvironment environment = new MockEnvironment();
        for (var source : new YamlPropertySourceLoader().load("dev", new ClassPathResource("application-dev.yml"))) {
            environment.getPropertySources().addLast(source);
        }
        SocialProperties empty = Binder.get(environment).bindOrCreate("justauth", Bindable.of(SocialProperties.class));
        assertNotNull(empty.getType());
        assertTrue(empty.getType().isEmpty());
        assertNull(empty.getType().get("gitee"));
        environment.setProperty("justauth.type.gitee.client-id", "local-test-app");
        SocialProperties configured = Binder.get(environment).bindOrCreate("justauth", Bindable.of(SocialProperties.class));
        assertEquals("local-test-app", configured.getType().get("gitee").getClientId());
    }

    @Test
    void coreSecurityRemainsEnabledAndConfigurationHasNoEmbeddedCredentials() throws Exception {
        List<Map<?, ?>> main = documents("application.yml");
        assertEquals(true, section(main, "tenant").get("enable"));
        assertEquals(true, section(main, "api-decrypt").get("enabled"));
        for (String resource : List.of("application.yml", "application-dev.yml", "application-prod.yml")) {
            for (Map<?, ?> root : documents(resource)) assertRuntimeCredentials(root);
        }
    }

    private void assertRuntimeCredentials(Map<?, ?> values) {
        for (var entry : values.entrySet()) {
            if (entry.getValue() instanceof Map<?, ?> nested) {
                assertRuntimeCredentials(nested);
            } else if (entry.getValue() instanceof String value
                && entry.getKey().toString().matches("(?i)password|userpassword|pass|token|jwt-secret-key|privateKey|publicKey|secret|access-key.*|client-secret")) {
                assertTrue(value.isBlank() || value.startsWith("${"), "Embedded credential at key: " + entry.getKey());
            }
        }
    }

    private List<Map<?, ?>> documents(String resource) throws Exception {
        List<Map<?, ?>> results = new ArrayList<>();
        try (var stream = new ClassPathResource(resource).getInputStream()) {
            for (Object document : new Yaml().loadAll(stream)) results.add(assertInstanceOf(Map.class, document));
        }
        return results;
    }

    private Map<?, ?> section(List<Map<?, ?>> documents, String key) {
        return documents.stream().filter(root -> root.containsKey(key))
            .map(root -> assertInstanceOf(Map.class, root.get(key))).findFirst().orElseThrow();
    }
}
