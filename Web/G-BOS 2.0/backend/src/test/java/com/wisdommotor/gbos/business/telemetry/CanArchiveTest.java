package com.wisdommotor.gbos.business.telemetry;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.config.business.CanArchiveConfiguration;
import com.wisdommotor.gbos.config.business.CanArchiveProperties;
import com.wisdommotor.gbos.controller.business.telemetry.CanArchiveController;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.mapper.business.telemetry.CanArchiveMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.domain.business.fleet.vo.VehicleVo;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveService;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveStorage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Tag;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.env.MapPropertySource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.sql.Timestamp;
import java.nio.file.Path;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mockStatic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Tag("dev")
class CanArchiveTest {
    @Test
    void validatesFramesAndDecodedValuesBeforeAndAfterPilotPrune() {
        var objects = new HashMap<String, byte[]>();
        CanArchiveStorage store = new CanArchiveStorage() {
            public void put(String key, byte[] body) { objects.put(key, body.clone()); }
            public byte[] get(String key) { return objects.get(key).clone(); }
        };
        exercise(store, "tenant-a", key -> objects.get(key)[0] ^= 1);
        assertEquals(1, objects.size());
    }

    /** 手动云端验收只使用此进程内的临时数据库。凭据留在宿主机。 */
    public static void main(String[] args) throws Exception {
        var config = new ObjectMapper().readTree(Path.of(args[0]).toFile());
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("archive-probe", Map.of(
                    "gbos.can-archive.enabled", "true",
                    "gbos.can-archive.region", config.required("region").asText(),
                    "gbos.can-archive.bucket", config.required("bucket").asText(),
                    "gbos.can-archive.secret-id", config.required("secret_id").asText(),
                    "gbos.can-archive.secret-key", config.required("secret_key").asText())));
            context.register(CanArchiveConfiguration.class);
            context.refresh();
            String tenant = "qa-" + UUID.randomUUID().toString().substring(0, 8);
            var segment = exercise(context.getBean(CanArchiveStorage.class), tenant, null);
            System.out.printf("CAN_ARCHIVE_VERIFIED frames=%d bytes=%d sha256=%s isolatedPrune=68 object=%s%n",
                    segment.frames(), segment.bytes(), segment.sha256(), segment.key());
        }
    }

    private static CanArchiveMapper.Segment exercise(CanArchiveStorage store, String tenant, Consumer<String> corruptObject) {
        var source = new DriverManagerDataSource("jdbc:h2:mem:archive-" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V018__can_reception.sql"),
                new ClassPathResource("db/migration/V020__can_archive.sql")).execute(source);
        var jdbc = new JdbcTemplate(source);
        var mapper = new CanArchiveMapper(source);
        var reception = new CanReceptionMapper(source);
        var transactions = new DataSourceTransactionManager(source);
        var fleet = org.mockito.Mockito.mock(FleetService.class);
        var json = new ObjectMapper();
        var documents = new BusinessDocuments(null, json);
        var who = new RequestIdentity(tenant, 100L, 1L);
        org.mockito.Mockito.when(fleet.detail(who, "sim-a"))
                .thenReturn(new VehicleVo("sim-a", "VIN-PILOT", "SIM-A", "EV", 0));
        var otherDept = new RequestIdentity(tenant, 101L, 2L);
        var otherTenant = new RequestIdentity("tenant-b", 100L, 1L);
        Instant minute = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(180);
        var filters = Map.of("vehicleId", "sim-a", "protocolId", "protocol-a",
                "from", minute.toString(), "to", minute.plusSeconds(60).toString());
        var query = new BusinessQueryBo(1, 200, filters);
        String insert = """
                INSERT INTO gb2_can_frame (tenant_id,dept_id,vehicle_id,event_key,protocol_id,can_id,channel,
                    recorded_at,received_at,source,data_hex,decoded_json) VALUES (?,?,'sim-a',?,'protocol-a',?,
                    'CAN1',?,?,'SIMULATION',?,?)
                """;
        for (int i = 0; i < 68; i++) {
            var sample = minute.plusSeconds(i / 34 + 1).plusMillis(i);
            String hex = "%016X".formatted(i);
            String decoded = """
                    [{"name":"车速","raw":%d,"value":%s,"unit":"km/h","quality":"VALID"}]
                    """.formatted(i, (37 + i / 10.0));
            jdbc.update(insert, who.tenantId(), who.deptId(), "can-archive-pilot-test-" + i,
                    0x18FF0000 + i % 34, Timestamp.from(sample.minusSeconds(1)), Timestamp.from(sample), hex, decoded);
        }
        jdbc.update(insert, otherDept.tenantId(), otherDept.deptId(), "different-dept", 123,
                Timestamp.from(minute), Timestamp.from(minute), "0001", "[]");
        jdbc.update(insert, otherTenant.tenantId(), otherTenant.deptId(), "different-tenant", 123,
                Timestamp.from(minute), Timestamp.from(minute), "0002", "[]");

        var original = reception.query(who, query);
        original.forEach(row -> row.put("decoded", documents.parseItems(row.remove("decoded_json"))));
        var archive = new CanArchiveService(mapper, store, json, documents, transactions,
                new CanArchiveProperties(null, null, null, null, false), fleet, reception);
        var segment = archive.archive(who, "sim-a", "protocol-a", minute);
        assertEquals(68, segment.frames());
        assertEquals(segment, archive.archive(who, "sim-a", "protocol-a", minute));
        assertTrue(segment.bytes() < 2_000);
        assertEquals(original, archive.history(who, query).rows());
        assertEquals(68, archive.history(who, new BusinessQueryBo(2, 10, filters)).total());
        assertEquals(original.subList(10, 20), archive.history(who, new BusinessQueryBo(2, 10, filters)).rows());
        assertEquals(0, archive.history(otherDept, query).total());
        assertEquals(0, archive.history(otherTenant, query).total());
        assertThrows(BusinessFault.class, () -> archive.prunePilot(who, "sim-a", "protocol-a", minute));
        assertEquals(68, reception.count(who, query));

        var pruneEnabled = new CanArchiveService(mapper, store, json, documents, transactions,
                new CanArchiveProperties(null, null, null, null, true), fleet, reception);
        if (corruptObject != null) {
            corruptObject.accept(segment.key());
            assertThrows(BusinessFault.class, () -> pruneEnabled.prunePilot(who, "sim-a", "protocol-a", minute));
            assertEquals(68, reception.count(who, query));
            corruptObject.accept(segment.key());
        }
        assertEquals(68, pruneEnabled.prunePilot(who, "sim-a", "protocol-a", minute));
        assertEquals(0, pruneEnabled.prunePilot(who, "sim-a", "protocol-a", minute));
        assertEquals(0, reception.count(who, query));
        assertEquals(1, reception.count(otherDept, query));
        assertEquals(1, reception.count(otherTenant, query));
        assertEquals(original, pruneEnabled.history(who, query).rows());
        if (corruptObject != null) {
            try (var identity = mockStatic(RequestIdentity.class)) {
                identity.when(() -> RequestIdentity.vehicleData(query.value("vehicleId"))).thenReturn(who);
                var mvc = MockMvcBuilders.standaloneSetup(new CanArchiveController(pruneEnabled)).build();
                mvc.perform(post("/gbos2/telemetry/can-archive/query").contentType("application/json")
                        .content(json.writeValueAsBytes(query)))
                        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(68))
                        .andExpect(jsonPath("$.data.rows[0].data_hex").value(original.getFirst().get("data_hex")))
                        .andExpect(jsonPath("$.data.rows[0].decoded[0].value").value(43.7));
            } catch (Exception e) {
                throw new AssertionError(e);
            }
        }
        return segment;
    }
}
