package com.wisdommotor.gbos.service.business.telemetry.archive;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Tag("dev")
class CanArchiveObjectKeyTest {
    @Test
    void changesTheDateAtBeijingMidnightAndKeepsVehicleIdentity() {
        String hash = "b".repeat(64);
        String before = CanArchiveObjectKey.named("tenant", 42, "vehicle-a", "测试/车辆",
                Instant.parse("2026-11-29T15:59:00Z"), "raw", "protocol-a", hash);
        String after = CanArchiveObjectKey.named("tenant", 42, "vehicle-b", "测试/车辆",
                Instant.parse("2026-11-29T16:00:00Z"), "decoded", "PowerBattery", hash);

        assertEquals("prod/telemetry-can/v2/tenant/42/测试-车辆_vehicle-a/2026-11-29/raw/protocol-a/2359-"
                + hash + ".json.zst", before);
        assertEquals("prod/telemetry-can/v2/tenant/42/测试-车辆_vehicle-b/2026-11-30/decoded/PowerBattery/0000-"
                + hash + ".json.zst", after);
    }

    @Test
    void boundsTheLabelWithoutTruncatingArchiveIdentity() {
        String vehicle = "v".repeat(36);
        String stream = "s".repeat(36);
        String hash = "a".repeat(64);
        String key = CanArchiveObjectKey.named("租".repeat(20), Long.MAX_VALUE, vehicle,
                "车".repeat(255), Instant.parse("2026-11-29T16:00:00Z"), "decoded", stream, hash);
        assertEquals(250, key.length());
        assertTrue(key.contains("_" + vehicle + "/2026-11-30/decoded/" + stream + "/"));
        assertTrue(key.endsWith(hash + ".json.zst"));
    }
}
