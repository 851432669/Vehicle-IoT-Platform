package com.wisdommotor.gbos.controller.business.report;

import com.wisdommotor.gbos.service.business.report.ReportService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;

import cn.dev33.satoken.annotation.SaCheckPermission;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.web.bind.annotation.*;
import org.springframework.beans.factory.annotation.Value;

import java.util.Map;

/** 运营与五类统计报表契约，分页结果可由前端导出CSV。 */
@RestController
@RequestMapping("/gbos2/reports")
public class ReportController {
    private final ReportService service;
    private final OriginalHistoryService original;
    private final boolean originalHistoryEnabled;

    /** 注入报表计算服务。 */
    public ReportController(ReportService service, OriginalHistoryService original,
                            @Value("${gbos.original-history.enabled:false}") boolean originalHistoryEnabled) {
        this.service = service;
        this.original = original;
        this.originalHistoryEnabled = originalHistoryEnabled;
    }

    /** 按固定报表名读取事实投影，未知报表返回404。 */
    @PostMapping("/{report}/query")
    @SaCheckPermission("gbos2:report:read")
    public R<BusinessPageVo> query(
            @PathVariable String report, @RequestBody BusinessQueryBo query) {
        var who = RequestIdentity.vehicleData(query.value("vehicleId"));
        return R.ok(originalHistoryEnabled && original.supportsReport(report) ? original.combined(query,
                page -> original.report(who, report, page), page -> service.query(who, report, page))
                : service.query(who, report, query));
    }

    @PostMapping("/signal-window/query")
    @SaCheckPermission("gbos2:report:read")
    public R<Map<String,Object>> signalWindow(@RequestBody BusinessQueryBo query) {
        return R.ok(service.signalWindow(RequestIdentity.vehicleData(query.value("vehicleId")), query));
    }

    /** 单车或车队图文体检报告聚合：汇总基础档案、里程趋势、速度分布与故障码排行。 */
    @PostMapping("/vehicle-profile/query")
    @SaCheckPermission("gbos2:report:read")
    public R<Map<String, Object>> vehicleProfile(@RequestBody BusinessQueryBo query) {
        return R.ok(service.vehicleProfile(RequestIdentity.vehicleData(query.value("vehicleId")), query));
    }

    /** 运营和安全大屏读取同一时间范围的聚合。 */
    @PostMapping("/screen")
    @SaCheckPermission("gbos2:report:read")
    public R<Map<String, Object>> screen(@RequestBody BusinessQueryBo query) {
        return R.ok(service.screen(RequestIdentity.vehicleData(), query));
    }
}
