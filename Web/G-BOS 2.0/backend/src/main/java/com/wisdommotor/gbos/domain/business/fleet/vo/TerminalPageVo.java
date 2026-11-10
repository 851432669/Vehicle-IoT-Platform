package com.wisdommotor.gbos.domain.business.fleet.vo;

import java.util.List;

/** Terminal分页响应，归属MVC视图模型层，不携带业务服务实现。 */
public record TerminalPageVo(List<TerminalVo> rows, long total, int page, int pageSize) {}
