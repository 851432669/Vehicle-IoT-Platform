package com.wisdommotor.gbos.controller.business.report;

import com.wisdommotor.gbos.service.business.report.ReportService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** 运营与五类统计报表契约，分页结果可由前端导出CSV。 */
@RestController
@RequestMapping("/gbos2/reports")
public class ReportController {
    private final ReportService service;

    /** 注入报表计算服务。 */
    public ReportController(ReportService service) {
        this.service = service;
    }

    /** 按固定报表名读取事实投影，未知报表返回404。 */
    @PostMapping("/{report}/query")
    @SaCheckPermission("gbos2:report:read")
    public R<BusinessPageVo> query(
            @PathVariable String report, @RequestBody BusinessQueryBo query) {
        return R.ok(service.query(RequestIdentity.current(), report, query));
    }

    /** 单车或车队图文体检报告聚合：汇总基础档案、里程趋势、速度分布与故障码排行。 */
    @PostMapping("/vehicle-profile/query")
    @SaCheckPermission("gbos2:report:read")
    public R<Map<String, Object>> vehicleProfile(@RequestBody BusinessQueryBo query) {
        return R.ok(service.vehicleProfile(RequestIdentity.current(), query));
    }

    /** 运营和安全大屏读取同一时间范围的聚合。 */
    @PostMapping("/screen")
    @SaCheckPermission("gbos2:report:read")
    public R<Map<String, Object>> screen(@RequestBody BusinessQueryBo query) {
        return R.ok(service.screen(RequestIdentity.current(), query));
    }
}
