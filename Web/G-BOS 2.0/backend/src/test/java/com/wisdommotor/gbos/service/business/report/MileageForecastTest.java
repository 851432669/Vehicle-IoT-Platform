package com.wisdommotor.gbos.service.business.report;

import static org.junit.jupiter.api.Assertions.*;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("dev")
class MileageForecastTest {
    /** 周期样本应从真实日期识别工作日差异，用独立后段误差校准。 */
    @Test
    void selectsWeekdayModelAndKeepsForecastDatesAfterReportEnd() {
        var history = new TreeMap<LocalDate, Double>();
        LocalDate start = LocalDate.of(2026, 10, 1);
        for (int offset = 0; offset < 31; offset++) {
            LocalDate date = start.plusDays(offset);
            history.put(date, date.getDayOfWeek().compareTo(DayOfWeek.FRIDAY) > 0 ? 20.0 : 200.0);
        }
        var result = MileageForecast.evaluate(history, history.lastKey(), history.lastKey().plusDays(1));
        assertEquals("available", result.get("status"));
        assertEquals("weekday-median", result.get("model"));
        assertEquals(0.0, result.get("holdoutMaeKm"));
        assertTrue((int) result.get("minCalibrationSamples") >= 8);
        var days = (List<?>) result.get("next7DaysMileage");
        assertEquals(7, days.size());
        assertEquals("2026-11-02", ((Map<?, ?>) days.getFirst()).get("date"));
        assertEquals(1040.0, result.get("projected7DayTotal"));
    }

    /** 最近完整日未观测及有效日期过少都必须明确返回不可预测。 */
    @Test
    void requiresLatestCompleteDayAndEnoughBacktestSamples() {
        var history = new TreeMap<LocalDate, Double>();
        LocalDate today = LocalDate.of(2026, 11, 30);
        history.put(today.minusDays(3), 120.0);
        history.put(today.minusDays(1), 80.0);
        var result = MileageForecast.evaluate(history, today.minusDays(1), today);
        assertEquals("insufficient", result.get("status"));
        assertEquals(List.of(), result.get("next7DaysMileage"));
        for (int day = 2; day <= 29; day++) history.put(today.minusDays(day), 100.0);
        assertEquals("insufficient", MileageForecast.evaluate(history, today, today).get("status"));
    }
}
