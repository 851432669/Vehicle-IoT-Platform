package com.wisdommotor.gbos.service.business.telemetry.archive;

import java.util.concurrent.CompletableFuture;

public interface CanArchiveStorage {
    void put(String key, byte[] payload);
    byte[] get(String key);

    default CompletableFuture<Void> putAsync(String key, byte[] payload) {
        return CompletableFuture.runAsync(() -> put(key, payload));
    }

    default CompletableFuture<byte[]> getAsync(String key) {
        return CompletableFuture.supplyAsync(() -> get(key));
    }
}
