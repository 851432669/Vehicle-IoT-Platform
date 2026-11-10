package com.wisdommotor.gbos.service.business.support;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

/** 表单字段读取工具；只处理转换，领域规则留在各业务服务中。 */
public final class BusinessValues {
    /** 工具类不需要实例。 */
    private BusinessValues() {}

    /** 获取可选文本，缺省为空。 */
    public static String text(Map<String, Object> values, String key) {
        Object value = values.get(key);
        return value == null ? "" : value.toString().trim();
    }

    /** 校验业务必填文本，不重复包装底层异常。 */
    public static String required(Map<String, Object> values, String key) {
        String value = text(values, key);
        if (value.isEmpty()) throw new BusinessFault("FIELD_REQUIRED", key + "不能为空");
        return value;
    }

    /** 金额和里程统一按十进制定点数解析。 */
    public static BigDecimal decimal(Map<String, Object> values, String key) {
        String value = text(values, key);
        return value.isEmpty() ? BigDecimal.ZERO : new BigDecimal(value.replace("¥", ""));
    }

    /** 读取可选日期，日期格式由统一异常边界反馈。 */
    public static LocalDate date(Map<String, Object> values, String key) {
        String value = text(values, key);
        return value.isEmpty() ? null : LocalDate.parse(value);
    }

    /** 对有业务意义的非负金额/里程做一次检查。 */
    public static BigDecimal nonNegative(Map<String, Object> values, String key) {
        BigDecimal value = decimal(values, key);
        if (value.signum() < 0) throw new BusinessFault("VALUE_INVALID", key + "不能为负数");
        return value;
    }
}
