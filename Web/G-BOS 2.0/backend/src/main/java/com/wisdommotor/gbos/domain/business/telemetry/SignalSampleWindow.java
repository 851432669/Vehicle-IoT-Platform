package com.wisdommotor.gbos.domain.business.telemetry;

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
}
