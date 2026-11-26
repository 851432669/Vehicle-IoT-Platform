package com.wisdommotor.gbos.service.business.telemetry.archive;

public interface CanArchiveStorage {
    void put(String key, byte[] payload);
    byte[] get(String key);
}
