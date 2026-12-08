package com.wisdommotor.gbos.service.business.monitoring;

import com.wisdommotor.gbos.domain.business.fleet.Vehicle;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.mapper.business.monitoring.MonitoringMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

/** 监控读模型合并档案、最新遥测和个人偏好；无定位数据时明确未知。 */
@Service
@org.springframework.context.annotation.Import(com.wisdommotor.gbos.config.business.TelemetryReceptionProperties.class)
public class MonitoringService {
    private final FleetMapper fleet;
    private final AssetReadMapper metadata;
    private final TelemetryMapper telemetry;
    private final MonitoringMapper mapper;
    private final FleetService assets;
    private final com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper reception;
    private final com.wisdommotor.gbos.config.business.TelemetryReceptionProperties receptionProperties;

    /** 构造领域读模型，不用控制器拼接数据库结果。 */
    public MonitoringService(
            FleetMapper fleet,
            TelemetryMapper telemetry,
            MonitoringMapper mapper,
            FleetService assets,
            AssetReadMapper metadata,
            com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper reception,
            com.wisdommotor.gbos.config.business.TelemetryReceptionProperties receptionProperties) {
        this.fleet = fleet;
        this.telemetry = telemetry;
        this.mapper = mapper;
        this.assets = assets;
        this.metadata = metadata;
        this.reception=reception;
        this.receptionProperties=receptionProperties;
    }

    /** 只返回匹配车辆的标识和车牌，避免为精确查询生成实时监控快照。 */
    @Transactional(readOnly = true)
    public List<Map<String, String>> resolveVehicle(RequestIdentity who, String identifier) {
        String key = identifier.trim().toLowerCase(Locale.ROOT);
        if (key.isEmpty() || key.length() > 128) {
            throw new BusinessFault("QUERY_INVALID", "请提供有效的车牌、VIN、车辆 ID 或终端号");
        }
        return fleet.resolveIdentifier(who.tenantId(), who.deptId(), key, Instant.now()).stream()
                .map(vehicle -> Map.of("id", vehicle.id(), "name", vehicle.plateNo()))
                .toList();
    }

    /** 分页车辆树与监控表共用同一输出，在线状态以最近五分钟有效上报为准。 */
    public BusinessPageVo query(RequestIdentity who, BusinessQueryBo query) {
        Instant now=Instant.now(), cutoff=now.minus(receptionProperties.getOnlineTimeout());
        var receipts=new HashMap<String,Map<String,Object>>();
        for(var value:reception.latest(who)) receipts.put(String.valueOf(value.get("vehicle_id")),value);
        var snapshots = new HashMap<String, Map<String, Object>>();
        for (var sample : telemetry.latest(who.tenantId(), who.deptId(), 5001))
            snapshots.put(String.valueOf(sample.get("vehicle_id")), sample);
        var preferences = new HashMap<String, Map<String, Object>>();
        for (var value : mapper.preferences(who.tenantId(), who.deptId(), who.userId()))
            preferences.put(String.valueOf(value.get("vehicle_id")), value);
        String keyword =
                query.value("keyword").replace("!", "!!").replace("%", "!%").replace("_", "!_");
        var vehicles = fleet.search(who.tenantId(), who.deptId(), keyword, "", 5001, 0);
        if (vehicles.size() > 5000)
            throw new BusinessFault("QUERY_TOO_LARGE", "车辆树超过5000辆，请使用关键词筛选");
        var details = new HashMap<String, Map<String, Object>>();
        for (var value :
                metadata.metadata(
                        who.tenantId(), who.deptId(), vehicles.stream().map(Vehicle::id).toList()))
            details.put(String.valueOf(value.get("_id")), value);
        Map<String, List<String>> terminals = new HashMap<>();
        for (var binding :
                fleet.activeBindingsForScope(who.tenantId(), who.deptId(), Instant.now()))
            terminals
                    .computeIfAbsent(
                            String.valueOf(binding.get("vehicle_id")), id -> new ArrayList<>())
                    .add(String.valueOf(binding.get("terminal_no")));
        List<Map<String, Object>> rows = new ArrayList<>();
        for (var vehicle : vehicles) {
            var snapshot = snapshots.get(vehicle.id());
            var preference = preferences.getOrDefault(vehicle.id(), Map.of());
            var row = new LinkedHashMap<String, Object>();
            row.put("id", vehicle.id());
            row.put("name", vehicle.plateNo());
            row.put("selfNo", details.getOrDefault(vehicle.id(), Map.of()).get("自编号"));
            row.put("productionNo", details.getOrDefault(vehicle.id(), Map.of()).get("生产序号"));
            row.put("vin", vehicle.vin());
            row.put("group", Objects.toString(details.getOrDefault(vehicle.id(), Map.of()).get("组织名称"), "未分配组织"));
            row.put("importedGroup", details.getOrDefault(vehicle.id(), Map.of()).get("importedGroup"));
            row.put("importedTerminal", details.getOrDefault(vehicle.id(), Map.of()).get("importedTerminal"));
            row.put("terminal", String.join(",", terminals.getOrDefault(vehicle.id(), List.of())));
            row.put("favorite", preference.getOrDefault("favorite", false));
            row.put("customGroup", preference.getOrDefault("group_name", ""));
            String state = "未知";
            var receipt=receipts.get(vehicle.id());
            boolean receiving=receipt!=null && ((java.sql.Timestamp)receipt.get("received_at")).toInstant().isAfter(cutoff);
            if (snapshot != null) {
                Instant at = ((java.sql.Timestamp) snapshot.get("recorded_at")).toInstant();
                boolean online = receipt==null ? at.isAfter(cutoff) : receiving;
                state =
                        !online
                                ? "离线"
                                : at.isBefore(cutoff) ? "在线" : ((Number) snapshot.get("speed")).doubleValue() > 0
                                        ? "行驶"
                                        : Boolean.TRUE.equals(snapshot.get("acc_on"))
                                                ? "ACC开"
                                                : "在线";
                row.put("longitude", snapshot.get("longitude"));
                row.put("latitude", snapshot.get("latitude"));
                row.put("soc", snapshot.get("soc"));
                row.put("speed", snapshot.get("speed"));
                row.put("recordedAt", at);
                row.put("source", snapshot.get("source"));
            }
            if(receipt!=null) {
                row.put("lastReceivedAt",((java.sql.Timestamp)receipt.get("received_at")).toInstant());
                row.put("receptionSource",receipt.get("source"));
                if(snapshot==null) {state=receiving?"在线":"离线";row.put("source",receipt.get("source"));}
            }
            row.put("status", state);
            if (!query.value("status").isEmpty() && !query.value("status").equals(state)) continue;
            if (query.value("favorite").equals("true") && !Boolean.TRUE.equals(row.get("favorite")))
                continue;
            if (!query.value("group").isEmpty()
                    && !query.value("group").equals(row.get("customGroup"))) continue;
            rows.add(row);
        }
        int from = (int) Math.min(query.offset(), rows.size()),
                to = Math.min(from + query.pageSize(), rows.size());
        var summary = new LinkedHashMap<String, Object>();
        summary.put("total", rows.size());
        summary.put(
                "online",
                rows.stream()
                        .filter(row -> !Set.of("离线", "未知").contains(row.get("status")))
                        .count());
        summary.put("running", rows.stream().filter(row -> row.get("status").equals("行驶")).count());
        summary.put("offline", rows.stream().filter(row -> row.get("status").equals("离线")).count());
        summary.putAll(
                telemetry.onlineDays(
                        who.tenantId(),
                        who.deptId(),
                        rows.stream().map(row -> String.valueOf(row.get("id"))).toList()));
        for (var bucket :
                Map.of(
                                "offline1to3",
                                new long[] {86400, 3 * 86400},
                                "offline3to7",
                                new long[] {3 * 86400, 7 * 86400},
                                "offline7",
                                new long[] {7 * 86400, Long.MAX_VALUE})
                        .entrySet())
            summary.put(
                    bucket.getKey(),
                    rows.stream()
                            .filter(
                                    row -> {
                                        Object value = row.get("recordedAt");
                                        if (!(value instanceof Instant at)) return false;
                                        long age = Duration.between(at, Instant.now()).toSeconds();
                                        return age >= bucket.getValue()[0]
                                                && age < bucket.getValue()[1];
                                    })
                            .count());
        return new BusinessPageVo(
                rows.subList(from, to), rows.size(), query.page(), query.pageSize(), summary);
    }

    /** 读取当前用户习惯，缺省值集中定义且不会冒充已有保存结果。 */
    public Map<String, Object> habit(RequestIdentity who) {
        var value = mapper.habit(who.tenantId(), who.deptId(), who.userId());
        return value == null
                ? Map.of(
                        "positionRefresh",
                        30,
                        "alarmRefresh",
                        60,
                        "vehicleDisplay",
                        "车牌号",
                        "mapProvider",
                        "百度地图")
                : value;
    }

    /** 输入在HTTP边界验证，持久层使用可信用户主键。 */
    @Transactional
    public void habit(RequestIdentity who, com.wisdommotor.gbos.domain.business.monitoring.bo.UserHabitBo input) {
        mapper.saveHabit(
                who.tenantId(),
                who.deptId(),
                who.userId(),
                input.positionRefresh(),
                input.alarmRefresh(),
                input.vehicleDisplay(),
                input.mapProvider());
    }

    /** 收藏、取消收藏与用户分组共享一次原子更新；浏览器显隐仍留在客户端。 */
    @Transactional
    public void preference(RequestIdentity who, String vehicle, boolean favorite, String group) {
        assets.lockForReference(who, vehicle);
        if (group.length() > 64) throw new BusinessFault("VALUE_INVALID", "分组名称最多64字");
        mapper.save(who.tenantId(), who.deptId(), who.userId(), vehicle, favorite, group.trim());
    }
}
