package com.wisdommotor.gbos.business.telemetry;

import cn.dev33.satoken.interceptor.SaInterceptor;
import com.jayway.jsonpath.JsonPath;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.common.tenant.helper.TenantHelper;
import com.wisdommotor.gbos.config.business.CanDeviceProperties;
import com.wisdommotor.gbos.controller.business.telemetry.CanDeviceController;
import com.wisdommotor.gbos.controller.business.telemetry.TelemetrySubmission;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.service.business.monitoring.MonitoringService;
import com.wisdommotor.gbos.service.business.protocol.ProtocolRegistryService;
import com.wisdommotor.gbos.service.business.telemetry.CanDeviceSessions;
import com.wisdommotor.gbos.service.business.telemetry.SignalService;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.request.async.DeferredResult;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.IntSupplier;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Tag("dev")
class CanDeviceTest {
    private static final byte[] KEY = new byte[32];
    private static final String DEVICE = "test-sender";
    private static final String VEHICLE = "sim-id";
    private final CanDeviceSessions sessions = new CanDeviceSessions(new CanDeviceProperties(
            DEVICE, Base64.getUrlEncoder().withoutPadding().encodeToString(KEY),
            "tenant-a", 22L, "protocol-a", Set.of(VEHICLE)));

    @Test
    void authenticatesDeviceBySingleUseProof() throws Exception {
        var challenge = sessions.challenge(DEVICE);
        assertEquals(60, challenge.expiresIn());
        String proof = proof(challenge.nonce());
        assertThrows(ResponseStatusException.class, () -> sessions.prove("other", challenge.nonce(), proof));
        assertThrows(ResponseStatusException.class, () -> sessions.prove(DEVICE, challenge.nonce(), "A".repeat(43)));

        var scope = sessions.prove(DEVICE, challenge.nonce(), proof);
        assertEquals("tenant-a", scope.identity().tenantId());
        assertEquals(22L, scope.identity().deptId());
        assertEquals(Set.of(VEHICLE), scope.vehicleIds());
        assertEquals(600, sessions.issue(scope).expiresIn());
        assertSame(scope, sessions.require("Bearer " + sessions.issue(scope).token()));
        assertThrows(ResponseStatusException.class, () -> sessions.prove(DEVICE, challenge.nonce(), proof));
    }

    @Test
    void mvcAuthenticatesWithoutWebSessionAndRejectsOutsideScope() throws Exception {
        var submission = mock(TelemetrySubmission.class);
        var controller = new CanDeviceController(sessions, mock(MonitoringService.class),
                mock(ProtocolRegistryService.class), mock(SignalService.class), mock(TelemetryService.class), submission);
        var mvc = MockMvcBuilders.standaloneSetup(controller)
                .addInterceptors(new SaInterceptor(ignored -> fail("网页认证不可参与设备接入"))).build();

        mvc.perform(post("/can-device/challenge").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"test-sender\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.expiresIn").value(60));
        mvc.perform(post("/can-device/frames").contentType(MediaType.APPLICATION_JSON).content(frame(VEHICLE, "protocol-a", "SIMULATION")))
                .andExpect(status().isUnauthorized());
        var challenge = sessions.challenge(DEVICE);
        String authorization = "Bearer " + sessions.issue(sessions.prove(DEVICE, challenge.nonce(), proof(challenge.nonce()))).token();
        for (String body : new String[]{frame("other", "protocol-a", "SIMULATION"),
                frame(VEHICLE, "other", "SIMULATION"), frame(VEHICLE, "protocol-a", "REAL")}) {
            mvc.perform(post("/can-device/frames").contentType(MediaType.APPLICATION_JSON)
                            .header("Authorization", authorization).content(body))
                    .andExpect(status().isForbidden());
        }
        verifyNoInteractions(submission);
    }

    @Test
    void deviceHandshakeAndAuthorizedFrameUseExistingIngest() throws Exception {
        var monitoring = mock(MonitoringService.class);
        var protocols = mock(ProtocolRegistryService.class);
        var signals = mock(SignalService.class);
        var submission = mock(TelemetrySubmission.class);
        when(protocols.detail(any(), eq("version"), eq("protocol-a")))
                .thenReturn(Map.of("适用范围", "SIMULATION_ONLY"));
        when(monitoring.query(any(), any())).thenReturn(new BusinessPageVo(
                List.of(Map.of("id", VEHICLE, "name", "SIM-01")), 1, 1, 200));
        when(signals.ingest(any(), anyList())).thenReturn(1);
        when(submission.submit(any(), any())).thenAnswer(call -> {
            var response = new DeferredResult<ResponseEntity<R<Integer>>>();
            response.setResult(ResponseEntity.ok(R.ok(call.<IntSupplier>getArgument(1).getAsInt())));
            return response;
        });
        var mvc = MockMvcBuilders.standaloneSetup(new CanDeviceController(sessions, monitoring, protocols,
                signals, mock(TelemetryService.class), submission)).build();
        try (var tenant = mockStatic(TenantHelper.class)) {
            tenant.when(() -> TenantHelper.dynamic(eq("tenant-a"), any(Supplier.class)))
                    .thenAnswer(call -> call.<Supplier<?>>getArgument(1).get());
            String challenge = sessions.challenge(DEVICE).nonce();
            String handshake = """
                    {"deviceId":"test-sender","nonce":"%s","proof":"%s"}
                    """.formatted(challenge, proof(challenge));
            var reply = mvc.perform(post("/can-device/handshake").contentType(MediaType.APPLICATION_JSON).content(handshake))
                    .andExpect(status().isOk()).andReturn();
            String token = JsonPath.read(reply.getResponse().getContentAsString(), "$.data.token");
            var accepted = mvc.perform(post("/can-device/frames").contentType(MediaType.APPLICATION_JSON)
                            .header("Authorization", "Bearer " + token).content(frame(VEHICLE, "protocol-a", "SIMULATION")))
                    .andExpect(request().asyncStarted()).andReturn();
            mvc.perform(asyncDispatch(accepted)).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(1));
            verify(signals).ingest(argThat(identity -> identity.tenantId().equals("tenant-a") && identity.deptId() == 22L),
                    argThat(frames -> frames.size() == 1 && VEHICLE.equals(frames.getFirst().vehicleId())));
        }
    }

    private static String frame(String vehicle, String protocol, String source) {
        return """
                [{"vehicleId":"%s","protocolId":"%s","source":"%s","eventKey":"sample",
                  "recordedAt":"2026-11-26T00:00:00Z","canId":"0x18FFE442","extended":true,"dataHex":"0102"}]
                """.formatted(vehicle, protocol, source);
    }

    private static String proof(String nonce) throws Exception {
        var mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(KEY, "HmacSHA256"));
        byte[] plaintext = ("gbos-can-device/v1\n" + DEVICE + "\n" + nonce).getBytes(StandardCharsets.UTF_8);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(plaintext));
    }
}
