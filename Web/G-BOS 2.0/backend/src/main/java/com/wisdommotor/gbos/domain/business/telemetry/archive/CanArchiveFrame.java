package com.wisdommotor.gbos.domain.business.telemetry.archive;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.HexFormat;

/** 持久归档格式 v1，保留已解析快照，原帧以字节保存。 */
public record CanArchiveFrame(String eventKey, String vehicleId, String protocolId, long canId, String channel,
                              String recordedAt, String receivedAt, String source, byte[] data, String decodedJson, String terminalId) {
    public Map<String, Object> receipt() {
        var row = new LinkedHashMap<String, Object>();
        row.put("_id", eventKey);
        row.put("vehicle_id", vehicleId);
        row.put("protocol_id", protocolId);
        row.put("can_id", canId);
        row.put("channel", channel);
        row.put("recorded_at", Timestamp.from(Instant.parse(recordedAt)));
        row.put("received_at", Timestamp.from(Instant.parse(receivedAt)));
        row.put("source", source);
        row.put("data_hex", HexFormat.of().withUpperCase().formatHex(data));
        row.put("decoded_json", decodedJson);
        return row;
    }
}
