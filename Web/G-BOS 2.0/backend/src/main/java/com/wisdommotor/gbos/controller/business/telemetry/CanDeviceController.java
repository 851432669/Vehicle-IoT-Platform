package com.wisdommotor.gbos.controller.business.telemetry;

import cn.dev33.satoken.annotation.SaIgnore;
import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.common.tenant.helper.TenantHelper;
import com.wisdommotor.gbos.domain.business.protocol.bo.CanFrameBo;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import com.wisdommotor.gbos.service.business.monitoring.MonitoringService;
import com.wisdommotor.gbos.service.business.protocol.ProtocolRegistryService;
import com.wisdommotor.gbos.service.business.telemetry.CanDeviceSessions;
import com.wisdommotor.gbos.service.business.telemetry.CanDeviceSessions.Scope;
import com.wisdommotor.gbos.service.business.telemetry.SignalService;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.context.request.async.DeferredResult;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;

@SaIgnore
@RestController
@RequestMapping("/can-device")
@ConditionalOnProperty(name = "gbos.can-device.enabled", havingValue = "true")
public class CanDeviceController {
    private static final String SIMULATION = "SIMULATION";
    private static final int PAGE_SIZE = 200;
    private final CanDeviceSessions sessions;
    private final MonitoringService monitoring;
    private final ProtocolRegistryService protocols;
    private final SignalService signals;
    private final TelemetryService telemetry;
    private final TelemetrySubmission submission;

    public CanDeviceController(CanDeviceSessions sessions, MonitoringService monitoring,
            ProtocolRegistryService protocols, SignalService signals, TelemetryService telemetry,
            TelemetrySubmission submission) {
        this.sessions = sessions;
        this.monitoring = monitoring;
        this.protocols = protocols;
        this.signals = signals;
        this.telemetry = telemetry;
        this.submission = submission;
    }

    public record Device(String deviceId) {}
    public record Proof(String deviceId, String nonce, String proof) {}

    @PostMapping("/challenge")
    public R<CanDeviceSessions.Challenge> challenge(@RequestBody Device device) {
        return R.ok(sessions.challenge(device.deviceId()));
    }

    @PostMapping("/handshake")
    public R<CanDeviceSessions.Session> handshake(@RequestBody Proof input) {
        Scope scope = sessions.prove(input.deviceId(), input.nonce(), input.proof());
        return TenantHelper.dynamic(scope.identity().tenantId(), () -> {
            protocol(scope);
            var allowed = fleet(scope).stream().map(row -> row.get("id").toString())
                    .collect(java.util.stream.Collectors.toUnmodifiableSet());
            if (allowed.isEmpty()) throw forbidden();
            return R.ok(sessions.issue(new Scope(scope.identity(), scope.protocolId(), allowed)));
        });
    }

    @PostMapping("/{action:protocols|resolution|collection|fleet|seed|receipts}")
    public R<?> query(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @PathVariable String action, @RequestBody BusinessQueryBo query) {
        Scope scope = sessions.require(authorization);
        var who = scope.identity();
        return R.ok(TenantHelper.dynamic(who.tenantId(), () -> switch (action) {
            case "protocols" -> page(List.of(protocol(scope)), query);
            case "resolution", "collection" -> protocols.query(who, action, new BusinessQueryBo(
                    query.page(), query.pageSize(), Map.of("protocolId", scope.protocolId())));
            case "fleet" -> page(fleet(scope), query);
            case "seed" -> {
                requireVehicle(scope, query.value("vehicleId"));
                var window = QueryWindow.from(query.filters());
                if (Duration.between(window.from(), window.to()).compareTo(Duration.ofSeconds(1)) > 0)
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "续接里程只允许读取一个采样秒");
                var mileage = telemetry.facts(who, query).reversed().stream()
                        .filter(point -> point.valid() && !point.drift() && point.mileage() != null)
                        .findFirst().map(point -> Map.of("mileage", point.mileage()));
                yield Map.of("points", mileage.stream().toList());
            }
            case "receipts" -> {
                requireVehicle(scope, query.value("vehicleId"));
                var filters = Map.of("vehicleId", query.value("vehicleId"), "protocolId", scope.protocolId(),
                        "eventKey", query.value("eventKey"));
                yield signals.receptions(who, new BusinessQueryBo(query.page(), query.pageSize(), filters));
            }
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }));
    }

    @PostMapping("/frames")
    public DeferredResult<ResponseEntity<R<Integer>>> frames(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @RequestBody @Size(min = 1, max = 1000) List<@NotNull @Valid CanFrameBo> frames) {
        Scope scope = sessions.require(authorization);
        for (var frame : frames) {
            requireVehicle(scope, frame.vehicleId());
            if (!SIMULATION.equals(frame.source()) || !scope.protocolId().equals(frame.protocolId())) throw forbidden();
        }
        return submission.submit(scope.identity(), () -> signals.ingest(scope.identity(), frames));
    }

    @PostMapping("/positions")
    public DeferredResult<ResponseEntity<R<Integer>>> positions(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @RequestBody @Size(min = 1, max = 1000) List<@NotNull @Valid TelemetrySampleBo> positions) {
        Scope scope = sessions.require(authorization);
        for (var point : positions) {
            requireVehicle(scope, point.vehicleId());
            if (!SIMULATION.equals(point.source())) throw forbidden();
        }
        return submission.submit(scope.identity(), () -> telemetry.ingest(scope.identity(), positions));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<R<Void>> deviceError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(R.fail(error.getStatusCode().value(), error.getReason()));
    }

    private Map<String, Object> protocol(Scope scope) {
        var row = protocols.detail(scope.identity(), "version", scope.protocolId());
        if (!"SIMULATION_ONLY".equals(row.get("适用范围"))) throw forbidden();
        return row;
    }

    private List<Map<String, Object>> fleet(Scope scope) {
        var rows = new ArrayList<Map<String, Object>>();
        for (int page = 1; ; page++) {
            var result = monitoring.query(scope.identity(), new BusinessQueryBo(page, PAGE_SIZE, Map.of()));
            for (var row : result.rows()) {
                if (scope.vehicleIds().contains(String.valueOf(row.get("id"))) &&
                        String.valueOf(row.get("name")).startsWith("SIM-")) {
                    var deviceRow = new java.util.LinkedHashMap<>(row);
                    deviceRow.keySet().retainAll(Set.of("id", "name", "status", "longitude", "latitude",
                            "soc", "speed", "recordedAt", "lastReceivedAt", "receptionSource"));
                    rows.add(deviceRow);
                }
            }
            if (rows.size() == scope.vehicleIds().size() || (long) page * PAGE_SIZE >= result.total()) return rows;
        }
    }

    private BusinessPageVo page(List<Map<String, Object>> rows, BusinessQueryBo query) {
        int start = (int) Math.min(query.offset(), rows.size());
        return new BusinessPageVo(rows.subList(start, Math.min(start + query.pageSize(), rows.size())),
                rows.size(), query.page(), query.pageSize());
    }

    private void requireVehicle(Scope scope, String vehicleId) {
        if (!scope.vehicleIds().contains(vehicleId)) throw forbidden();
    }

    private ResponseStatusException forbidden() {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, "设备只可访问授权的模拟车辆和协议");
    }
}
