package com.wisdommotor.gbos.domain.business.support.vo;

import java.util.List;
import java.util.Map;

/** 与3008表格对应的只读投影；列值不包含租户、密码或数据库内部属性。 */
public record BusinessPageVo(
        List<Map<String, Object>> rows,
        long total,
        int page,
        int pageSize,
        Map<String, Object> summary) {
    /** 无图表的列表保持原四字段构造方式，汇总独立于当前页行数。 */
    public BusinessPageVo(List<Map<String, Object>> rows, long total, int page, int pageSize) {
        this(rows, total, page, pageSize, Map.of());
    }
}
