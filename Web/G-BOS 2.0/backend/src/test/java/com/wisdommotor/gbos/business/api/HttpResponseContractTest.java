package com.wisdommotor.gbos.business.api;

import com.wisdommotor.gbos.controller.business.alarm.AlarmEventController;
import com.wisdommotor.gbos.controller.business.fleet.FleetController;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import org.junit.jupiter.api.*;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** 检查HTTP序列化契约，认证主体在测试线程模拟；不冒称该用例验证生产认证。 */
@Tag("dev")
class HttpResponseContractTest {
    /** 返回的领域ID必须位于data，不能被R.ok(String)重载吞成提示消息。 */
    @Test
    void createdStringIdentifiersStayInData() throws Exception {
        var who = new RequestIdentity("test", 1L, 1L);
        try (var identity = mockStatic(RequestIdentity.class)) {
            identity.when(RequestIdentity::current).thenReturn(who);
            var alarms = mock(AlarmEventService.class);
            when(alarms.ingest(eq(who), any())).thenReturn("event-1");
            var fleet = mock(FleetService.class);
            when(fleet.bind(eq(who), any())).thenReturn("binding-1");
            var mvc =
                    MockMvcBuilders.standaloneSetup(
                                    new AlarmEventController(alarms), new FleetController(fleet))
                            .build();
            mvc.perform(
                            post("/gbos2/events")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"eventKey\":\"test\",\"vehicleId\":\"v\",\"startedAt\":\"2026-10-30T00:00:00Z\",\"type\":\"test\",\"level\":0,\"speed\":0,\"source\":\"SIMULATION\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data").value("event-1"));
            mvc.perform(
                            post("/gbos2/fleet/bindings")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"vehicleId\":\"v\",\"terminalId\":\"t\",\"startsAt\":\"2026-10-30T00:00:00Z\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data").value("binding-1"));
        }
    }
}
