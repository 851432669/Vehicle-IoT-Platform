package com.wisdommotor.gbos.controller.business.report;

import cn.dev33.satoken.annotation.SaCheckPermission;
import cn.dev33.satoken.annotation.SaCheckRole;
import cn.dev33.satoken.annotation.SaMode;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.report.OriginalSync.*;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.report.OriginalReportSyncService;
import java.io.IOException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Source reports and their import, scoped to the authenticated organization. */
@RestController
@RequestMapping("/gbos2/original-history")
@ConditionalOnProperty(name = "gbos.original-history.enabled", havingValue = "true")
public class OriginalPriorityHistoryController {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private final OriginalReportSyncService sync;

    public OriginalPriorityHistoryController(OriginalReportSyncService sync) {
        this.sync = sync;
    }

    @PostMapping("/coverage")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<List<ReportDay>> coverage(@RequestBody BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        var from = window.from().atZone(ZONE).toLocalDate();
        var through = window.to().minusNanos(1).atZone(ZONE).toLocalDate();
        if (ChronoUnit.DAYS.between(from, through) > 365) {
            throw new BusinessFault("SOURCE_SYNC_INVALID", "同步状态单次最多查看 366 天。");
        }
        return R.ok(sync.reportCoverage(RequestIdentity.current(), from, through));
    }

    @PostMapping(path = "/import", consumes = "multipart/form-data")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<Receipt> importReport(@RequestParam String kind,
            @RequestParam LocalDate from, @RequestParam LocalDate through, @RequestParam int expected,
            @RequestParam MultipartFile file) throws IOException {
        if (file.isEmpty() || file.getSize() > 8L * 1024 * 1024 ||
                file.getOriginalFilename() == null || !file.getOriginalFilename().toLowerCase(java.util.Locale.ROOT).endsWith(".xlsx")) {
            throw new BusinessFault("SOURCE_SYNC_INVALID", "请选择不超过 8 MB 的原站 XLSX 文件。");
        }
        return R.ok(sync.importFile(RequestIdentity.current(), kind, from, through, expected, file.getBytes()));
    }

    public record DailyImportRequest(String kind, LocalDate day, int expected, List<Map<String, Object>> rows) {}

    @PostMapping("/import-daily")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<Receipt> importDaily(@RequestBody DailyImportRequest input) {
        if (input == null) throw new BusinessFault("SOURCE_SYNC_INVALID", "缺少日报导入参数。");
        return R.ok(sync.importDailyRecords(
                RequestIdentity.current(), input.kind(), input.day(), input.expected(), input.rows()));
    }

    @PostMapping("/linked-vehicles")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<List<LinkedVehicle>> linkedVehicles() {
        return R.ok(sync.linkedVehicles(RequestIdentity.current()));
    }

    @PostMapping("/register-vehicles")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<VehicleImport> registerVehicles(@RequestBody List<SourceVehicle> vehicles) {
        return R.ok(sync.registerVehicles(RequestIdentity.current(), vehicles));
    }

    @PostMapping("/signal-coverage")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<List<SignalCoverageDay>> signalCoverage(@RequestBody BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        var from = window.from().atZone(ZONE).toLocalDate();
        var through = window.to().minusNanos(1).atZone(ZONE).toLocalDate();
        if (ChronoUnit.DAYS.between(from, through) > 365) {
            throw new BusinessFault("SOURCE_SYNC_INVALID", "信号覆盖状态单次最多查看 366 天。");
        }
        if ("true".equals(query.value("receiptsOnly"))) {
            return R.ok(sync.verifiedSignalCoverage(RequestIdentity.current(), from, through, query.value("vehicleId")));
        }
        return R.ok(sync.signalCoverage(RequestIdentity.current(), from, through));
    }

    public record SignalImportRequest(
            String vehicleId,
            LocalDate day,
            List<String> systems,
            Integer totalRows,
            List<SignalMinuteBlock> blocks) {}

    @PostMapping("/import-signals")
    @SaCheckRole(value = {"superadmin", "gbos_admin"}, mode = SaMode.OR)
    public R<Receipt> importSignals(@RequestBody SignalImportRequest input) {
        if (input == null || input.totalRows() == null) throw new BusinessFault("SOURCE_SYNC_INVALID", "缺少子系统信号导入参数或记录数。");
        return R.ok(sync.importSignalChunk(
                RequestIdentity.current(), input.vehicleId(), input.day(),
                input.systems(), input.totalRows(), input.blocks()));
    }

    @PostMapping("/running/query")
    @SaCheckPermission("gbos2:report:read")
    public R<BusinessPageVo> running(@RequestBody BusinessQueryBo query) {
        return read("source-running", query);
    }

    @PostMapping("/offline/query")
    @SaCheckPermission("gbos2:report:read")
    public R<BusinessPageVo> offline(@RequestBody BusinessQueryBo query) {
        return read("source-offline", query);
    }

    @PostMapping("/alarm-events/query")
    @SaCheckPermission("gbos2:alarm:list")
    public R<BusinessPageVo> alarms(@RequestBody BusinessQueryBo query) {
        return read("source-alarm-events", query);
    }

    private R<BusinessPageVo> read(String kind, BusinessQueryBo query) {
        RequestIdentity who = RequestIdentity.vehicleData(query.value("vehicleId"));
        QueryWindow window = QueryWindow.from(query.filters());
        LocalDate from = window.from().atZone(ZONE).toLocalDate();
        LocalDate through = window.to().minusNanos(1).atZone(ZONE).toLocalDate();
        return R.ok(sync.readReport(who, kind, from, through, query));
    }
}
