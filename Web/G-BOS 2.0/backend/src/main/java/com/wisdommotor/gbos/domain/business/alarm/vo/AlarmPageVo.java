package com.wisdommotor.gbos.domain.business.alarm.vo;

import java.util.List;

/** Alarm分页响应，归属MVC视图模型层，不携带业务服务实现。 */
public record AlarmPageVo(List<AlarmVo> rows, long total, int page, int pageSize) {}
