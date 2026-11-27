package com.wisdommotor.gbos.domain.business.telemetry.archive;

import java.time.Instant;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

public final class CanSecond {
    public static final int BUCKET_SECONDS = 60;

    private CanSecond() {}

    public record Key(String vehicle, String system, long second) {
        public long minute() {
            return Math.floorDiv(second, BUCKET_SECONDS) * BUCKET_SECONDS;
        }
    }

    public record Change(Key key, Instant capturedAt, String event, String source, Map<String, Object> fields) {}

    public record Value(long micros, String event, Object value) {}

    /** 每个字段独立保留来源顺序，晚收到的旧报文只补字段，不覆盖较新的值。 */
    public record Sample(long micros, String event, String source, Map<String, Value> fields) {
        public static Sample empty() {
            return new Sample(Long.MIN_VALUE, "", "", Map.of());
        }

        public Sample merge(Change change) {
            long time = Math.addExact(Math.multiplyExact(change.capturedAt().getEpochSecond(), 1_000_000),
                    change.capturedAt().getNano() / 1_000);
            var next = new LinkedHashMap<>(fields);
            change.fields().forEach((key, value) -> {
                var old = next.get(key);
                if (old == null || ((value != null || old.value() == null)
                        && follows(time, change.event(), old.micros(), old.event()))) {
                    next.put(key, new Value(time, change.event(), value));
                }
            });
            if (follows(time, change.event(), micros, event)) return new Sample(time, change.event(), change.source(), next);
            return new Sample(micros, event, source, next);
        }

        public Sample merge(Sample incoming) {
            var merged = new LinkedHashMap<>(fields);
            incoming.fields.forEach((name, newer) -> merged.merge(name, newer, (left, right) -> {
                if (left.value() == null && right.value() != null) return right;
                if (left.value() != null && right.value() == null) return left;
                return follows(right.micros(), right.event(), left.micros(), left.event()) ? right : left;
            }));
            var newest = follows(incoming.micros, incoming.event, micros, event) ? incoming : this;
            return new Sample(newest.micros, newest.event, newest.source, merged);
        }

        private static boolean follows(long time, String event, long previous, String previousEvent) {
            return time > previous || (time == previous && event.compareToIgnoreCase(previousEvent) >= 0);
        }
    }

    public record Stored(Key key, byte[] payload, Instant updated) {
        @Override public boolean equals(Object value) {
            return value instanceof Stored row && key.equals(row.key) && updated.equals(row.updated)
                    && Arrays.equals(payload, row.payload);
        }

        @Override public int hashCode() {
            return Objects.hash(key, updated, Arrays.hashCode(payload));
        }
    }

    public record Bucket(String tenant, long department, String vehicle, String system, long minute) {}

    public record Segment(Bucket bucket, String objectKey, String sha256, long mask, Instant sourceUpdated) {}

    public record Archived(long second, String payload) {}
}
