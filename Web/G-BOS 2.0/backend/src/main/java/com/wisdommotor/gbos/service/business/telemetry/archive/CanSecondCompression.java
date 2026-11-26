package com.wisdommotor.gbos.service.business.telemetry.archive;

import com.github.luben.zstd.ZstdInputStreamNoFinalizer;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

final class CanSecondCompression {
    private CanSecondCompression() {}

    static String unpack(byte[] payload) {
        try (var input = new ZstdInputStreamNoFinalizer(new ByteArrayInputStream(payload))) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException error) {
            throw new IllegalStateException("CAN 秒快照无法解压", error);
        }
    }
}
