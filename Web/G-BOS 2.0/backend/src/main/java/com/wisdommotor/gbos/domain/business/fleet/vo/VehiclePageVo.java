package com.wisdommotor.gbos.domain.business.fleet.vo;

import java.util.List;

/** Vehicle分页响应，归属MVC视图模型层，不携带业务服务实现。 */
public record VehiclePageVo(List<VehicleVo> rows, long total, int page, int pageSize) {}
