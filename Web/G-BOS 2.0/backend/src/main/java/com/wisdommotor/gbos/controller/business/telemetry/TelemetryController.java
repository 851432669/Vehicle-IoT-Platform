package com.wisdommotor.gbos.controller.business.telemetry;

import com.wisdommotor.gbos.domain.business.protocol.bo.CanFrameBo;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import com.wisdommotor.gbos.service.business.telemetry.SignalService;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;

import cn.dev33.satoken.annotation.SaCheckPermission;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.validation.annotation.Validated;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.context.request.async.DeferredResult;

import java.util.*;

/** 标准遥测、回放和整车信号入口；接入权限与业务读取权限分离。 */
@Validated
@RestController
@RequestMapping("/gbos2/telemetry")
public class TelemetryController {
    private final TelemetryService service;
    private final SignalService signals;
    private final TelemetrySubmission submission;
    private final OriginalHistoryService original;
    private final boolean originalHistoryEnabled;

    /** 注入遥测服务。 */
    public TelemetryController(TelemetryService service, SignalService signals, TelemetrySubmission submission,
                               OriginalHistoryService original,
                               @Value("${gbos.original-history.enabled:false}") boolean originalHistoryEnabled) {
        this.service = service;
        this.signals = signals;
        this.submission = submission;
        this.original = original;
        this.originalHistoryEnabled = originalHistoryEnabled;
    }

    /** 仅授权集成账号可写入明确来源的标准化点。 */
    @PostMapping("/ingest")
    @SaCheckPermission("gbos2:integration:telemetry")
    public DeferredResult<ResponseEntity<R<Integer>>> ingest(
            @RequestBody @Size(min = 1, max = 1000) List<@Valid TelemetrySampleBo> input) {
        var identity = RequestIdentity.current();
        return submission.submit(identity, () -> service.ingest(identity, input));
    }

    /** 接入已由网关拆帧的CAN报文，二进制文件上传不会自动假装解析成功。 */
    @PostMapping("/can-frames")
    @SaCheckPermission("gbos2:integration:telemetry")
    public DeferredResult<ResponseEntity<R<Integer>>> frames(
            @RequestBody @Size(min = 1, max = 1000) List<@Valid CanFrameBo> frames) {
        var identity = RequestIdentity.current();
        return submission.submit(identity, () -> signals.ingest(identity, frames));
    }

    /** 车辆数据查看者可读取当前授权范围内的接收与解码记录。 */
    @PostMapping("/can-frames/query")
    @SaCheckPermission("gbos2:telemetry:read")
    public R<BusinessPageVo> receptions(@RequestBody BusinessQueryBo query) {
        return R.ok(signals.receptions(RequestIdentity.vehicleData(query.value("vehicleId")),query));
    }

    /** 回放返回轨迹、停车区间和速度统计。 */
    @PostMapping("/playback")
    @SaCheckPermission("gbos2:telemetry:read")
    public R<Map<String, Object>> playback(@RequestBody BusinessQueryBo query) {
        return R.ok(service.playback(RequestIdentity.vehicleData(query.value("vehicleId")), query));
    }

    /** 十六个整车系统的页面各自映射此受限系统名查询。 */
    @PostMapping("/signals/{system}/query")
    @SaCheckPermission("gbos2:telemetry:read")
    public R<BusinessPageVo> signals(
            @PathVariable String system, @RequestBody BusinessQueryBo query) {
        var who = RequestIdentity.vehicleData(query.value("vehicleId"));
        return R.ok(originalHistoryEnabled ? original.combined(query,
                page -> original.signals(who, system, page), page -> service.signals(who, system, page))
                : service.signals(who, system, query));
    }
}
