package com.wisdommotor.gbos.service.business.report;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import java.util.*;

/** One signal, ordered by time. Never retain the full decoded archive in memory. */
final class SignalWindow {
    private final String field;
    private final SignalDiagnostics diagnostics;
    private long[] times = new long[2048];
    private double[] values = new double[2048];
    private int count, input, filtered;

    private final Map<String,Integer> labels;
    SignalWindow(String field) { this(field,false); }
    SignalWindow(String field, boolean categorical) {
        this.field = field;
        diagnostics = new SignalDiagnostics(field);
        labels = categorical ? new LinkedHashMap<>() : null;
    }

    void add(long time, Object raw) {
        input++;
        diagnostics.frame(time,raw);
        if (raw == null || raw.toString().isBlank()) {diagnostics.missing(); return;}
        double v;
        if (labels != null) {
            String label = raw.toString().trim();
            if (label.length()>120 || (!labels.containsKey(label) && labels.size()>=512))
                throw new BusinessFault("QUERY_INVALID","状态种类过多，请缩短时间范围或改选连续量");
            v = labels.computeIfAbsent(label, ignored -> labels.size());
        } else try {
            v = raw instanceof Number number ? number.doubleValue() : Double.parseDouble(raw.toString());
        } catch (NumberFormatException invalid) {
            diagnostics.missing();
            filtered++;
            return;
        }
        if (labels == null && ReportDeepDiveHelper.isPhysicalOutlier(field, v)) {
            diagnostics.reject(time,v);
            diagnostics.missing();
            filtered++;
            return;
        }
        if (count > 0 && time == times[count-1]) return;
        if (count > 0 && time < times[count-1])
            throw new BusinessFault("QUERY_INVALID", "记录时序异常，无法计算全量指标");
        if (count == times.length) {
            if (count >= 3_000_000) throw new BusinessFault("QUERY_TOO_LARGE", "请缩小信号时间范围");
            int length = Math.min(3_000_000, 2 * count);
            times = Arrays.copyOf(times, length);
            values = Arrays.copyOf(values, length);
        }
        diagnostics.accept(time,v,labels!=null);
        times[count] = time;
        values[count++] = v;
    }

    Map<String,Object> result(int budget) {
        var result = new LinkedHashMap<String,Object>();
        if (labels != null) result.put("labels", List.copyOf(labels.keySet()));
        result.put("diagnostics", diagnostics.finish());
        result.put("input", input);
        result.put("filtered", filtered);
        result.put("raw", count <= budget);
        if (count == 0) {
            result.put("points", List.of());
            return result;
        }
        var metrics = SignalAnalysis.measure(times, values, count);
        result.put("metrics", metrics);
        long limit = ((Number)metrics.get("gapLimit")).longValue();
        BitSet keep = new BitSet(count);
        if (count <= budget) keep.set(0, count);
        else {
            // Extrema per time bucket, plus the actual endpoints and strongest adjacent step.
            keep.set(0);
            keep.set(count-1);
            int buckets = (budget-4)/2;
            long duration = times[count-1]-times[0]+1;
            int min = 0, max = 0, jump = 0;
            long bucket = 0;
            double step = 0;
            for (int i=1; i<count; i++) {
                long next = (times[i]-times[0])*buckets/duration;
                if (next != bucket) {
                    keep.set(min);
                    keep.set(max);
                    min = max = i;
                    bucket = next;
                }
                if (values[i]<values[min]) min = i;
                if (values[i]>values[max]) max = i;
                double delta = Math.abs(values[i]-values[i-1]);
                if (times[i]-times[i-1] <= limit && delta > step) {
                    step = delta;
                    jump = i;
                }
            }
            keep.set(min);
            keep.set(max);
            if (jump>0) keep.set(jump-1, jump+1);
        }
        var points = new ArrayList<List<Number>>();
        if (labels != null) {
            int changes=0;
            for (int i=1;i<count;i++) {
                if (values[i]!=values[i-1] && times[i]-times[i-1]<=limit) {
                    if (++changes<=budget) keep.set(i-1,i+1);
                }
            }
            result.put("changes", changes);
            result.put("partialStates", changes>budget && count>budget);
        }
        int remaining = budget/2;
        long gapStart = 0, gapEnd = 0, longest = 0;
        for (int i=0; i<count; i++) {
            if (i>0 && times[i]-times[i-1]>limit) {
                if (times[i]-times[i-1]>longest) {
                    longest = times[i]-times[i-1];
                    gapStart = times[i-1];
                    gapEnd = times[i];
                }
                // Preserve the exact boundaries for common gaps without unbounded output.
                if (remaining-- > 0) keep.set(i-1,i+1);
            }
        }
        if (longest > 0) result.put("longestGap", List.of(gapStart,gapEnd));
        // A decimated interval must never be mistaken for a telemetry outage.
        long start = 0, end = 0;
        for (int i=0; i<count; i++) {
            if (i>0 && times[i]-times[i-1]>Math.max(limit,end-start)) {
                start = times[i-1];
                end = times[i];
            }
            if (!keep.get(i)) continue;
            points.add(end>start ? List.of(times[i],values[i],start,end) : List.of(times[i],values[i]));
            start = end = 0;
        }
        result.put("points", points);
        return result;
    }
}
