package com.wisdommotor.gbos.service.business.telemetry;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.wisdommotor.gbos.config.business.CanDeviceProperties;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.Set;

/** 独立于网页会话的单实例设备接入凭据。 */
@Component
@ConditionalOnProperty(name = "gbos.can-device.enabled", havingValue = "true")
@EnableConfigurationProperties(CanDeviceProperties.class)
public class CanDeviceSessions {
    private static final Duration CHALLENGE_TTL = Duration.ofSeconds(60);
    private static final Duration SESSION_TTL = Duration.ofMinutes(10);
    private static final String SIGNING_CONTEXT = "gbos-can-device/v1";
    private final Cache<String, Boolean> challenges = Caffeine.newBuilder()
            .maximumSize(512).expireAfterWrite(CHALLENGE_TTL).build();
    private final Cache<String, Scope> sessions = Caffeine.newBuilder()
            .maximumSize(128).expireAfterWrite(SESSION_TTL).build();
    private final SecureRandom random = new SecureRandom();
    private final SecretKeySpec key;
    private final String deviceId;
    private final Scope configuredScope;

    public record Scope(RequestIdentity identity, String protocolId, Set<String> vehicleIds) {}
    public record Challenge(String nonce, long expiresIn) {}
    public record Session(String token, long expiresIn) {}

    public CanDeviceSessions(CanDeviceProperties config) {
        if (!present(config.deviceId()) || !config.deviceId().matches("[A-Za-z0-9._-]{1,64}") ||
                !present(config.key()) || !config.key().matches("[A-Za-z0-9_-]{43}") ||
                !present(config.tenantId()) || config.deptId() == null || config.deptId() <= 0 ||
                !present(config.protocolId()) || config.vehicleIds() == null || config.vehicleIds().isEmpty()) {
            throw new IllegalArgumentException("设备接入需要完整凭据和租户、组织、模拟协议、车辆范围");
        }
        key = new SecretKeySpec(Base64.getUrlDecoder().decode(config.key()), "HmacSHA256");
        deviceId = config.deviceId();
        configuredScope = new Scope(new RequestIdentity(config.tenantId(), config.deptId(), 0L),
                config.protocolId(), Set.copyOf(config.vehicleIds()));
    }

    public Challenge challenge(String id) {
        if (!deviceId.equals(id)) throw unauthorized();
        String nonce = randomValue();
        challenges.put(nonce, true);
        return new Challenge(nonce, CHALLENGE_TTL.toSeconds());
    }

    public Scope prove(String id, String nonce, String proof) {
        if (!deviceId.equals(id) || !encodedValue(nonce) || !encodedValue(proof) ||
                !MessageDigest.isEqual(sign(SIGNING_CONTEXT + "\n" + id + "\n" + nonce),
                        Base64.getUrlDecoder().decode(proof)) ||
                challenges.asMap().remove(nonce) == null) throw unauthorized();
        return configuredScope;
    }

    public Session issue(Scope scope) {
        String token = randomValue();
        sessions.put(token, scope);
        return new Session(token, SESSION_TTL.toSeconds());
    }

    public Scope require(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) throw unauthorized();
        String token = authorization.substring(7);
        Scope scope = encodedValue(token) ? sessions.getIfPresent(token) : null;
        if (scope == null) throw unauthorized();
        return scope;
    }

    private byte[] sign(String text) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(text.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException error) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", error);
        }
    }

    private String randomValue() {
        byte[] data = new byte[32];
        random.nextBytes(data);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }

    private static boolean present(String value) {
        return value != null && !value.isBlank();
    }

    private static boolean encodedValue(String value) {
        return value != null && value.matches("[A-Za-z0-9_-]{43}");
    }

    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "设备凭据、挑战或会话无效");
    }
}
