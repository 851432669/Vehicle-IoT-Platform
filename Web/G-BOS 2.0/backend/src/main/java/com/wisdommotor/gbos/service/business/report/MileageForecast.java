package com.wisdommotor.gbos.service.business.report;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;

/** 用完整业务日回测里程预测，并用后段留出的滚动误差计算区间。 */
final class MileageForecast {
    private static final double TARGET_COVERAGE = 0.8;
    private static final int MIN_CALIBRATION = 8;
    private static final int DAYS_AHEAD = 7;
    private static final List<String> MODELS = List.of("recent-median", "weekday-median");

    private MileageForecast() {}

    static Map<String, Object> evaluate(NavigableMap<LocalDate, Double> history, LocalDate completeThrough, LocalDate reportThrough) {
        if (history.size() < 21 || !history.containsKey(completeThrough) || reportThrough.isAfter(completeThrough.plusDays(1))) {
            return unavailable(history.size(), "可比的完整里程日期不足，或最近完整日缺少数据。");
        }
        LocalDate validationFrom = completeThrough.minusDays(14);
        String model = null;
        double best = Double.POSITIVE_INFINITY;
        for (String candidate : MODELS) {
            var errors = errors(history, candidate, history.firstKey().plusDays(7), validationFrom.minusDays(1), 1);
            if (errors.size() < 5) continue;
            double mae = mean(errors);
            if (mae < best) {
                best = mae;
                model = candidate;
            }
        }
        if (model == null) return unavailable(history.size(), "模型比较所需的历史回测样本不足。");

        var days = new ArrayList<Map<String, Object>>();
        var validationErrors = new ArrayList<Double>();
        int minCalibration = Integer.MAX_VALUE;
        double total = 0;
        for (int future = 1; future <= DAYS_AHEAD; future++) {
            LocalDate target = reportThrough.plusDays(future);
            int horizon = Math.toIntExact(target.toEpochDay() - completeThrough.toEpochDay());
            var errors = errors(history, model, validationFrom, completeThrough, horizon);
            if (errors.size() < MIN_CALIBRATION) {
                return unavailable(history.size(), "同预测跨度的留出误差样本不足。");
            }
            Double estimate = predict(history, model, completeThrough, target);
            if (estimate == null) return unavailable(history.size(), "最近历史覆盖不足，无法计算未来里程。");
            errors.sort(Double::compare);
            int rank = Math.min(errors.size(), (int) Math.ceil((errors.size() + 1) * TARGET_COVERAGE));
            double radius = errors.get(rank - 1);
            minCalibration = Math.min(minCalibration, errors.size());
            validationErrors.addAll(errors);
            total += estimate;
            days.add(Map.of(
                    "date", target.toString(),
                    "predictedMileage", round(estimate),
                    "lowerBound", round(Math.max(0, estimate - radius)),
                    "upperBound", round(estimate + radius)));
        }
        var result = new LinkedHashMap<String, Object>();
        result.put("status", "available");
        result.put("model", model);
        result.put("observedDays", history.size());
        result.put("completedThrough", completeThrough.toString());
        result.put("nominalCoverage", TARGET_COVERAGE);
        result.put("minCalibrationSamples", minCalibration);
        result.put("holdoutMaeKm", round(mean(validationErrors)));
        result.put("next7DaysMileage", days);
        result.put("projected7DayTotal", round(total));
        return result;
    }

    /** 用每个历史目标日期之前已知的样本生成预测，避免引用目标当天及以后的数据。 */
    private static List<Double> errors(NavigableMap<LocalDate, Double> history, String model,
                                       LocalDate from, LocalDate to, int horizon) {
        var errors = new ArrayList<Double>();
        if (from.isAfter(to)) return errors;
        for (var day : history.subMap(from, true, to, true).entrySet()) {
            Double prediction = predict(history, model, day.getKey().minusDays(horizon), day.getKey());
            if (prediction != null) errors.add(Math.abs(day.getValue() - prediction));
        }
        return errors;
    }

    private static Double predict(NavigableMap<LocalDate, Double> history, String model, LocalDate origin, LocalDate target) {
        var known = history.headMap(origin, true);
        List<Double> samples = model.equals("weekday-median")
                ? known.entrySet().stream().filter(row -> row.getKey().getDayOfWeek() == target.getDayOfWeek())
                        .map(Map.Entry::getValue).sorted().toList()
                : known.tailMap(origin.minusDays(6), true).values().stream().sorted().toList();
        if (samples.size() < (model.equals("weekday-median") ? 1 : 4)) return null;
        int middle = samples.size() / 2;
        return samples.size() % 2 == 0
                ? (samples.get(middle - 1) + samples.get(middle)) / 2 : samples.get(middle);
    }

    private static Map<String, Object> unavailable(int observedDays, String reason) {
        return Map.of("status", "insufficient", "reason", reason,
                "observedDays", observedDays, "next7DaysMileage", List.of());
    }

    private static double mean(List<Double> values) {
        return values.stream().mapToDouble(Double::doubleValue).average().orElse(0);
    }

    private static double round(double value) {
        return Math.round(value * 100) / 100.0;
    }
}
