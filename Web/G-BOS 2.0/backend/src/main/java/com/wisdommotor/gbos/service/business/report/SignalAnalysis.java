package com.wisdommotor.gbos.service.business.report;

import java.time.Instant;
import java.util.*;

/** Statistics are calculated on report samples before plot decimation. */
final class SignalAnalysis {
    private SignalAnalysis() {}

    static Map<String, Object> normalize(List<Map<String, Object>> rows) {
        Map<String, Instant> latest = new HashMap<>();
        Map<String, Set<Instant>> seen = new HashMap<>();
        int input = rows.size();
        int invalid = 0, duplicate = 0, late = 0, output = 0;
        for (var row : rows) {
            String id = Objects.toString(row.get("vehicleId"), "").trim();
            if (id.isEmpty() || !(row.get("数据时间") instanceof Instant time)) {
                invalid++;
                continue;
            }
            if (!seen.computeIfAbsent(id, unused -> new HashSet<>()).add(time)) {
                duplicate++;
                continue;
            }
            if (latest.containsKey(id) && time.isBefore(latest.get(id))) late++;
            else latest.put(id, time);
            rows.set(output++, row);
        }
        rows.subList(output, input).clear();
        rows.sort(Comparator.comparing(row -> (Instant) row.get("数据时间")));
        return Map.of("version", "0.11.0", "input", input, "invalid", invalid,
                "duplicates", duplicate, "outOfOrder", late, "usable", output);
    }

    static void attach(Map<String, Object> stat, List<Map<String, Object>> points) {
        Map<String, List<Map<String, Object>>> groups = new TreeMap<>();
        for (var point : points) {
            groups.computeIfAbsent(point.get("vehicleId").toString(), unused -> new ArrayList<>()).add(point);
        }
        var ranked = new ArrayList<>(groups.entrySet());
        ranked.sort(Comparator.comparingInt(e -> -e.getValue().size()));
        Map<String, Object> vehicles = new LinkedHashMap<>();
        for (var entry : ranked) {
            var metrics = measure(entry.getValue());
            if (vehicles.isEmpty()) {
                stat.put("representativeVehicle", entry.getValue().getFirst().get("plateNo"));
                for (String key : List.of("first", "last", "delta", "motion")) stat.put(key, metrics.get(key));
            }
            vehicles.put(entry.getKey(), metrics);
        }
        stat.put("vehicleMetrics", vehicles);
    }

    private static double round(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private static Map<String, Object> measure(List<Map<String, Object>> points) {
        int n = points.size();
        long[] times = new long[n];
        double[] values = new double[n];
        for (int i = 0; i < n; i++) {
            times[i] = Instant.parse(points.get(i).get("time").toString()).toEpochMilli();
            values[i] = ((Number) points.get(i).get("value")).doubleValue();
        }
        return measure(times, values, n);
    }

    static Map<String, Object> measure(long[] times, double[] values, int n) {
        long[] gaps = new long[n - 1];
        int low = 0, high = 0;
        double sum = 0;
        for (int i = 0; i < n; i++) {
            if (i > 0) gaps[i - 1] = times[i] - times[i - 1];
            if (values[i] < values[low]) low = i;
            if (values[i] > values[high]) high = i;
            sum += values[i];
        }
        Arrays.sort(gaps);
        long median = n > 1 ? gaps[(n - 2) / 2] : 0;
        long limit = Math.clamp(4 * median, 2000L, 1200000L);
        double variation = 0, rate = 0, step = 0;
        int skipped = 0, jump = 0;
        boolean up = false, down = false;
        for (int i = 1; i < n; i++) {
            long dt = times[i] - times[i - 1];
            if (dt <= 0 || dt > limit) {
                skipped++;
                continue;
            }
            double delta = values[i] - values[i - 1];
            up |= delta > 0;
            down |= delta < 0;
            variation += Math.abs(delta);
            rate = Math.max(rate, Math.abs(delta) * 60000 / dt);
            if (Math.abs(delta) > Math.abs(step)) {
                step = delta;
                jump = i;
            }
        }
        boolean enough = n - skipped > 1;
        Map<String, Object> motion = new LinkedHashMap<>();
        motion.put("variation", enough ? round(variation) : null);
        motion.put("ratePerMinute", enough ? round(rate) : null);
        motion.put("trend", !enough ? "观测不足" : up && down ? "有升有降" : up ? "单调上升" : down ? "单调下降" : "平稳");
        motion.put("largestStep", jump == 0 ? null : Map.of("delta", round(step), "at", times[jump]));
        return Map.ofEntries(Map.entry("gapLimit", limit), Map.entry("count", n), Map.entry("first", values[0]), Map.entry("last", values[n-1]),
                Map.entry("delta", round(values[n-1] - values[0])), Map.entry("avg", round(sum/n)),
                Map.entry("min", values[low]), Map.entry("max", values[high]), Map.entry("minAt", times[low]),
                Map.entry("maxAt", times[high]), Map.entry("skipped", skipped), Map.entry("motion", motion));
    }
}
