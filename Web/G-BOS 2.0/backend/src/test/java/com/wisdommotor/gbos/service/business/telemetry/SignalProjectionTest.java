package com.wisdommotor.gbos.service.business.telemetry;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
class SignalProjectionTest {
    @Test void readsBothEncodingsWithoutFillingMissingValues() throws Exception {
        var json = new ObjectMapper();
        var row = json.writeValueAsString(java.util.Map.of("s", 0, "name", "运行", "other", java.util.List.of(1,2)));
        for (String encoded : java.util.List.of(row, json.writeValueAsString(row))) {
            var v = OriginalHistoryService.project(json, encoded, Set.of("s","name","missing"));
            assertEquals(java.util.Map.of("s", 0, "name", "运行"), v);
        }
        assertThrows(IllegalStateException.class, () -> OriginalHistoryService.project(json,"{",Set.of("s")));
    }
}
