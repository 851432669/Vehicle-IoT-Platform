package com.wisdommotor.gbos.domain.business.telemetry;

import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.Key;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** 等宽时间切片，每辆车在每个非空切片中最多保留一个采集秒。 */
public record SignalSampleWindow(QueryWindow window, long bucketSeconds) {
    public static SignalSampleWindow forReport(QueryWindow window, int vehicles) {
        int samplesPerVehicle = vehicles <= 8 ? 60 : Math.max(1, 200 / vehicles);
        long seconds = exclusiveSecond(window) - window.from().getEpochSecond();
        return new SignalSampleWindow(window, Math.ceilDiv(seconds, samplesPerVehicle));
    }

    public long fromSecond() {
        return window.from().getEpochSecond();
    }

    public long toSecond() {
        return exclusiveSecond(window);
    }

    public long bucketStart(long second) {
        return second - (second - fromSecond()) % bucketSeconds;
    }

    private static long exclusiveSecond(QueryWindow window) {
        return window.to().getEpochSecond() + (window.to().getNano() == 0 ? 0 : 1);
    }

    /** 同一采集秒按候选提供顺序覆盖，调用方可优先使用较新的存储层。 */
    public static final class Selector<T> {
        private final SignalSampleWindow sampling;
        private final Function<T, Key> keyOf;
        private final Map<String, Map<Long, T>> vehicles = new HashMap<>();
        private final Map<String, T> firstByVehicle = new HashMap<>();

        public Selector(SignalSampleWindow sampling, Function<T, Key> keyOf) {
            this.sampling = sampling;
            this.keyOf = keyOf;
        }

        public void add(T sample) {
            Key key = keyOf.apply(sample);
            var slots = vehicles.computeIfAbsent(key.vehicle(), unused -> new HashMap<>());
            slots.merge(sampling.bucketStart(key.second()), sample,
                    (previous, incoming) -> key.second() >= keyOf.apply(previous).second() ? incoming : previous);
            firstByVehicle.merge(key.vehicle(), sample,
                    (previous, incoming) -> key.second() <= keyOf.apply(previous).second() ? incoming : previous);
        }

        public List<T> samples() {
            var result = new ArrayList<T>();
            vehicles.forEach((vehicle, slots) -> {
                result.addAll(slots.values());
                // 观测集中在一个切片时，保留两个端点，避免短时上报只剩一个点。
                if (slots.size() == 1 && sampling.fromSecond() + sampling.bucketSeconds < sampling.toSecond()) {
                    T first = firstByVehicle.get(vehicle);
                    T last = slots.values().iterator().next();
                    if (keyOf.apply(first).second() < keyOf.apply(last).second()) result.add(first);
                }
            });
            result.sort(Comparator.comparingLong((T sample) -> keyOf.apply(sample).second())
                    .thenComparing(sample -> keyOf.apply(sample).vehicle()));
            return result;
        }
    }
}
