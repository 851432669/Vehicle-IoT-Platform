package com.wisdommotor.gbos.domain.business.telemetry;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.time.*;
import java.util.Map;

/** UTC半开查询区间；日期输入按业务时区展开为整天。 */
public record QueryWindow(Instant from, Instant to) {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    /** 时间区间必须为正；数据量上限由具体查询而非所有表单统一限制。 */
    public QueryWindow {
        if (!from.isBefore(to)) {
            throw new BusinessFault("QUERY_INVALID", "结束时间必须晚于开始时间");
        }
    }

    /** 从已有页面的日期筛选字段读取起止值，不改变界面日期语义。 */
    public static QueryWindow from(Map<String, String> filters) {
        String start = filters.getOrDefault("from", ""), end = filters.getOrDefault("to", "");
        for (String name : new String[] {"日期", "时间", "拍照日期", "维保日期", "发送时间"}) {
            if (start.isBlank()) start = filters.getOrDefault(name + ":from", "");
            if (end.isBlank()) end = filters.getOrDefault(name + ":to", "");
        }
        for (var filter : filters.entrySet()) {
            if (start.isBlank() && filter.getKey().endsWith(":from")) start = filter.getValue();
            if (end.isBlank() && filter.getKey().endsWith(":to")) end = filter.getValue();
        }
        LocalDate today = LocalDate.now(ZONE);
        Instant from = start.isBlank() ? today.atStartOfDay(ZONE).toInstant() : parse(start, false);
        Instant to =
                end.isBlank() ? today.plusDays(1).atStartOfDay(ZONE).toInstant() : parse(end, true);
        return new QueryWindow(from, to);
    }

    /** 日期结束值包含当天；带时区时间戳和本地日期时间均按明确规则解析。 */
    private static Instant parse(String value, boolean end) {
        if (value.length() == 10) {
            LocalDate date = LocalDate.parse(value);
            return (end ? date.plusDays(1) : date).atStartOfDay(ZONE).toInstant();
        }
        if (value.endsWith("Z") || value.matches(".*[+-]\\d{2}:\\d{2}$"))
            return OffsetDateTime.parse(value).toInstant();
        return LocalDateTime.parse(value.replace(' ', 'T')).atZone(ZONE).toInstant();
    }
}
