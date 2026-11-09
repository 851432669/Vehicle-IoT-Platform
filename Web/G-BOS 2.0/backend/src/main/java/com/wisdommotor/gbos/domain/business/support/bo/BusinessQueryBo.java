package com.wisdommotor.gbos.domain.business.support.bo;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;

import java.util.Map;

/** 页面查询契约：筛选键使用页面字段，分页与时间范围在入口只校验一次。 */
public record BusinessQueryBo(int page, int pageSize, Map<String, String> filters) {
    /** 规范化缺省分页并拒绝无界查询；字段值始终作为SQL参数。 */
    public BusinessQueryBo {
        if (page < 1 || pageSize < 1 || pageSize > 200) {
            throw new BusinessFault("QUERY_INVALID", "页码须为正，每页最多200条");
        }
        filters = filters == null ? Map.of() : Map.copyOf(filters);
    }

    /** 计算长整型偏移，避免页码乘法溢出。 */
    public long offset() {
        return ((long) page - 1) * pageSize;
    }

    /** 获取已去除空白的可选筛选值。 */
    public String value(String name) {
        return filters.getOrDefault(name, "").trim();
    }
}
