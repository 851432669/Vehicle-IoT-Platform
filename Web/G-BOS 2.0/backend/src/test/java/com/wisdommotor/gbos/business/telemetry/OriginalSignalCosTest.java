package com.wisdommotor.gbos.business.telemetry;

import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper.Key;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper.SignalMinuteInput;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveStorage;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
class OriginalSignalCosTest {
    @Test
    void offloadsSignalMinutesToCosVerifiesSha256AndReadsLegacyInlinePayloads() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:orig-cos-" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        new ResourceDatabasePopulator(
                new ClassPathResource("db/migration/V002__fleet.sql"),
                new ClassPathResource("db/migration/V029__original_gbos_history.sql"),
                new ClassPathResource("db/migration/V033__original_signal_cos_storage.sql")).execute(source);

        var jdbc = new JdbcTemplate(source);
        jdbc.update("INSERT INTO gb2_vehicle(id,tenant_id,dept_id,vin,plate_no,energy_type) VALUES('v1','t1',100,'VIN123','沪A00001','纯电动')");
        var objects = new ConcurrentHashMap<String, byte[]>();
        CanArchiveStorage store = new CanArchiveStorage() {
            @Override public void put(String key, byte[] payload) { objects.put(key, payload.clone()); }
            @Override public byte[] get(String key) { return objects.get(key).clone(); }
        };

        var cosMapper = new OriginalHistoryMapper(source, store);
        var who = new RequestIdentity("t1", 100L, 1L);
        byte[] cosPayload = "{\"carNo\":\"沪A00001\"}\n".getBytes(StandardCharsets.UTF_8);
        cosMapper.upsertSignalMinutes(who, "v1", "整车控制器",
                List.of(new SignalMinuteInput(1760000040L, new byte[]{5}, cosPayload)));

        assertEquals(1, objects.size());
        Map<String, Object> storedRow = jdbc.queryForMap(
                "SELECT payload, cos_key, payload_sha256 FROM gb2_original_signal_minute WHERE minute_epoch=1760000040");
        assertNull(storedRow.get("payload"));
        String cosKey = (String) storedRow.get("cos_key");
        assertNotNull(cosKey);
        assertTrue(cosKey.startsWith("prod/telemetry-can/original-history/v1/t1/100/v1/") && cosKey.endsWith(".ndjson.gz"));
        assertNotNull(storedRow.get("payload_sha256"));

        // Verify inline MySQL legacy rows still coexist and read back alongside COS-backed rows.
        byte[] inlinePayload = "{\"carNo\":\"legacy\"}\n".getBytes(StandardCharsets.UTF_8);
        jdbc.update("""
                INSERT INTO gb2_original_signal_minute(tenant_id,dept_id,vehicle_id,system_name,minute_epoch,second_index,payload)
                VALUES('t1',100,'v1','整车控制器',1760000100,?,?)
                """, new byte[]{1}, inlinePayload);

        var keys = List.of(new Key("v1", 1760000040L), new Key("v1", 1760000100L));
        var loaded = cosMapper.payloads(who, "整车控制器", keys);
        assertArrayEquals(cosPayload, loaded.get(keys.get(0)));
        assertArrayEquals(inlinePayload, loaded.get(keys.get(1)));

        // Verify > 48 COS objects flow through sliding-window semaphore cleanly.
        var manyInputs = new java.util.ArrayList<SignalMinuteInput>();
        var manyKeys = new java.util.ArrayList<Key>();
        for (int i = 1; i <= 60; i++) {
            long ep = 1760000100L + i * 60L;
            byte[] data = ("{\"carNo\":\"沪A00001\",\"seq\":" + i + "}\n").getBytes(StandardCharsets.UTF_8);
            manyInputs.add(new SignalMinuteInput(ep, new byte[]{(byte) (i % 60)}, data));
            manyKeys.add(new Key("v1", ep));
        }
        cosMapper.upsertSignalMinutes(who, "v1", "整车控制器", manyInputs);
        var manyLoaded = cosMapper.payloads(who, "整车控制器", manyKeys);
        assertEquals(60, manyLoaded.size());

        var first = cosMapper.signalBlocks(who, "整车控制器", keys);
        first.get(keys.getFirst())[0] ^= 0x21;
        assertArrayEquals(cosPayload, cosMapper.signalBlocks(who, "整车控制器", keys).get(keys.getFirst()));
        assertTrue(cosMapper.signalBlocks(new RequestIdentity("other", 100L, 1L), "整车控制器", keys).isEmpty());

        // Corrupt COS bytes -> checksum failure.
        objects.get(cosKey)[0] ^= 0x55;
        assertThrows(IllegalStateException.class, () -> cosMapper.payloads(who, "整车控制器", List.of(keys.get(0))));
    }
}
