package com.wisdommotor.gbos.service.business.report;

import cn.idev.excel.FastExcel;
import cn.idev.excel.context.AnalysisContext;
import cn.idev.excel.event.AnalysisEventListener;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.report.OriginalSync.*;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper.SignalMinuteInput;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper.SourceReportInput;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.zip.GZIPInputStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Validates first-party exports and imports whole report days as one transaction. */
@Service
public class OriginalReportSyncService {
    private static final int MAX_ROWS = 25_000;
    private static final int MAX_SIGNAL_MINUTE_BYTES = 4 * 1024 * 1024;
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter SIGNAL_TIME = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss").withZone(BEIJING);
    private static final TypeReference<Map<String, Object>> ROW = new TypeReference<>() {};
    private static final Map<String, String> DISPLAY = Map.of(
            "里程(KM)", "里程(km)", "车辆型号", "车型", "车速", "车速(km/h)");
    private static final Set<String> NUMERIC = Set.of("里程(km)", "车速(km/h)", "经度", "纬度");
    private static final Set<String> DAILY_KINDS = Set.of("energy", "charge", "fault", "alarm-stat");
    private static final Set<String> IGNORED_META = Set.of(
            "searchValue", "createBy", "updateBy", "remark", "params", "acceptLanguage", "secondDiff", "vehicleIds");

    private record Format(String archive, String dateColumn, List<String> headings) {}

    private static final Map<String, Format> FORMATS = Map.of(
            "running", format("source-running", "日期",
                    "车辆|日期|终端号|组织名称|里程(KM)|里程计算方式|运行时长|停车时长|离线时长"),
            "offline", format("source-offline", null,
                    "车辆|组织名称|终端号|生产序号|能源类型|车辆型号|最后GPS时间|离线时长|最后地理位置"),
            "alarm-events", format("source-alarm-events", "报警开始时间",
                    "车辆|组织名称|报警类型|报警等级|车速|报警描述|报警来源|风险级别|报警开始时间|持续时长|报警结束时间|经度|纬度|发生地点|处理状态|处理方式|处理内容|处理人|处理时间"));

    private final OriginalHistoryMapper mapper;
    private final ObjectMapper json;

    public OriginalReportSyncService(OriginalHistoryMapper mapper, ObjectMapper json) {
        this.mapper = mapper;
        this.json = json;
    }


    @Transactional
    public Receipt importFile(RequestIdentity who, String kind, LocalDate from, LocalDate through,
                              int expected, byte[] workbook) {
        var format = FORMATS.get(kind);
        if (format == null) throw invalid("不支持的原站报表。");
        if (through.isBefore(from) || ChronoUnit.DAYS.between(from, through) > 61) {
            throw invalid("单份文件的日期范围须有效，最多 62 天。");
        }
        if (format.dateColumn() == null && !from.equals(through)) throw invalid("在离线快照只能选择采集当天。");
        if (expected < 1 || expected > MAX_ROWS) throw invalid("原站记录数须在 1 至 25000 条之间。");
        var rows = read(workbook, format, expected);
        var partitions = new TreeMap<LocalDate, List<Map<String, Object>>>();
        for (var row : rows) {
            LocalDate day = format.dateColumn() == null ? from : parseDate(row.get(format.dateColumn()));
            if (day.isBefore(from) || day.isAfter(through)) throw invalid("文件含有超出所选日期范围的记录。");
            partitions.computeIfAbsent(day, key -> new ArrayList<>()).add(row);
        }
        if ("running".equals(kind) && partitions.size() != ChronoUnit.DAYS.between(from, through) + 1) {
            throw invalid("运行统计缺少日期，请使用按天统计，并勾选显示未运行车辆。");
        }
        var linked = mapper.linkedSourceVehicles(who);
        int added = 0, existing = 0;
        for (var entry : partitions.entrySet()) {
            var day = entry.getKey();
            var previous = mapper.lockSourceDay(who, format.archive(), day);
            if (!previous.isEmpty()) {
                if (!sameRows(previous, entry.getValue())) {
                    throw invalid(day + " 的现有归档与此文件不同，本次未写入数据。");
                }
                existing++;
                continue;
            }
            var inputs = entry.getValue().stream().map(values -> new SourceReportInput(
                    linked.get(values.get("_sourceVehicle")), encode(values))).toList();
            mapper.insertSourceDay(who, format.archive(), day, inputs);
            if (!sameRows(mapper.lockSourceDay(who, format.archive(), day), entry.getValue())) {
                throw invalid(day + " 的入库校验未通过。");
            }
            added++;
        }
        return new Receipt(rows.size(), added, existing);
    }

    /** 同步原 G-BOS 每日业务报表；仅将已绑定原平台车辆 ID 的本地注册车辆关联 vehicle_id，其余车辆暂保持未导入状态。 */
    @Transactional
    public Receipt importDailyRecords(RequestIdentity who, String kind, LocalDate day, int expected,
                                      List<Map<String, Object>> records) {
        if (!DAILY_KINDS.contains(kind)) throw invalid("不支持的原站日报类型。");
        if (day == null || !day.isBefore(LocalDate.now(BEIJING))) {
            throw invalid("历史日报请选择已结束的北京时间日期。");
        }
        if (expected < 1 || expected > MAX_ROWS) throw invalid("原站记录数须在 1 至 25000 条之间。");
        if (records == null || records.size() != expected) {
            throw invalid("导入记录数与原站记录数不一致。");
        }
        var cleaned = new ArrayList<Map<String, Object>>(records.size());
        for (var raw : records) {
            if (raw == null || raw.isEmpty()) throw invalid("原站日报记录不能为空。");
            var row = new TreeMap<String, Object>();
            raw.forEach((key, value) -> {
                if (!IGNORED_META.contains(key)) row.put(key, value);
            });
            if (Objects.toString(row.get("vehicleNo"), "").isBlank()) {
                throw invalid("原站日报存在缺少车牌号的记录。");
            }
            cleaned.add(row);
        }
        var previous = mapper.lockSourceDay(who, kind, day);
        if (!previous.isEmpty()) {
            if (!sameDailyRows(previous, cleaned)) {
                throw invalid(day + " 的现有归档与此批数据不同，本次未写入数据。");
            }
            return new Receipt(cleaned.size(), 0, 1);
        }
        var byExternalId = new LinkedHashMap<String, String>();
        var byPlate = new LinkedHashMap<String, String>();
        for (var profile : mapper.linkedVehicleProfiles(who)) {
            if (profile.valuesJson() == null || profile.valuesJson().isBlank()) continue;
            var values = decode(profile.valuesJson());
            Object ext = values.get("原平台车辆ID");
            if (ext == null || Objects.toString(ext, "").isBlank()) continue;
            byExternalId.putIfAbsent(Objects.toString(ext).strip(), profile.vehicleId());
            String sourcePlate = sourcePlate(values, profile.plateNo());
            if (sourcePlate != null && !sourcePlate.isBlank()) {
                byPlate.putIfAbsent(sourcePlate.strip(), profile.vehicleId());
            }
        }
        var inputs = cleaned.stream().map(values -> {
            String extId = Objects.toString(values.get("vehicleId"), "").strip();
            String plate = Objects.toString(values.get("vehicleNo"), "").strip();
            String localVehicleId = !extId.isEmpty() && byExternalId.containsKey(extId)
                    ? byExternalId.get(extId)
                    : byPlate.get(plate);
            return new SourceReportInput(localVehicleId, encode(values));
        }).toList();
        mapper.insertSourceDay(who, kind, day, inputs);
        if (!sameDailyRows(mapper.lockSourceDay(who, kind, day), cleaned)) {
            throw invalid(day + " 的入库校验未通过。");
        }
        return new Receipt(cleaned.size(), 1, 0);
    }




    /** 仅返回已在本地注册且绑定了原平台车辆 ID 的实车清单（含原平台组织路径），不触发其他未导入车辆建档。 */
    public List<LinkedVehicle> linkedVehicles(RequestIdentity who) {
        var result = new ArrayList<LinkedVehicle>();
        for (var profile : mapper.linkedVehicleProfiles(who)) {
            if (profile.valuesJson() == null || profile.valuesJson().isBlank()) continue;
            var values = decode(profile.valuesJson());
            String ext = Objects.toString(values.get("原平台车辆ID"), "").strip();
            if (ext.isEmpty()) continue;
            String orgPath = resolveOrgPath(values);
            String terminal = Objects.toString(values.getOrDefault("原平台终端号", values.getOrDefault("自编号", "")), "").strip();
            result.add(new LinkedVehicle(profile.vehicleId(), profile.plateNo(), ext, orgPath, terminal,
                    sourcePlate(values, profile.plateNo())));
        }
        result.sort((a, b) -> {
            int cmp = a.orgPath().compareTo(b.orgPath());
            return cmp != 0 ? cmp : a.plateNo().compareTo(b.plateNo());
        });
        return result;
    }

    private static String sourcePlate(Map<String, Object> values, String localPlate) {
        String name = Objects.toString(values.get("原平台车牌号"), "").strip();
        return name.isEmpty() ? localPlate : name;
    }

    private static String resolveOrgPath(Map<String, Object> values) {
        Object rawGroups = values.get("原平台分组");
        if (rawGroups instanceof List<?> outer && !outer.isEmpty()) {
            Object first = outer.getFirst();
            if (first instanceof List<?> parts && !parts.isEmpty()) {
                var joined = parts.stream()
                        .map(item -> Objects.toString(item, "").strip())
                        .filter(item -> !item.isEmpty())
                        .collect(java.util.stream.Collectors.joining(" / "));
                if (!joined.isBlank()) return joined;
            }
        }
        for (String fallbackKey : List.of("历史分组", "组织名称")) {
            String candidate = Objects.toString(values.get(fallbackKey), "").strip();
            if (!candidate.isEmpty()) return candidate;
        }
        return "未分组";
    }

    public List<ReportDay> reportCoverage(RequestIdentity who, LocalDate from, LocalDate through) {
        return mapper.sourceCoverage(who, from, through).stream()
                .map(row -> new ReportDay(row.kind(), row.date(), row.rows())).toList();
    }

    /** Registers a small selection from the verified original fleet inventory. */
    @Transactional
    public VehicleImport registerVehicles(RequestIdentity who, List<SourceVehicle> vehicles) {
        if (vehicles == null || vehicles.isEmpty() || vehicles.size() > 5) {
            throw invalid("每批请选择 1 至 5 辆原站车辆。");
        }
        var localByExternalId = new LinkedHashMap<String, LinkedVehicle>();
        for (var local : linkedVehicles(who)) localByExternalId.put(local.externalId(), local);
        var seen = new HashSet<Long>();
        var result = new ArrayList<LinkedVehicle>();
        int added = 0, linked = 0;
        for (var source : vehicles) {
            if (source == null || source.externalId() < 1 || !seen.add(source.externalId()) ||
                    source.plateNo() == null || source.plateNo().isBlank() || source.plateNo().length() > 64) {
                throw invalid("原站车辆 ID 或车牌无效。");
            }
            String externalId = Long.toString(source.externalId());
            var local = localByExternalId.get(externalId);
            if (local == null) {
                var values = new LinkedHashMap<String, Object>();
                values.put("车牌号", source.plateNo());
                values.put("原平台车辆ID", externalId);
                values.put("原平台车牌号", source.plateNo());
                values.put("原平台终端号", source.terminalNo());
                values.put("自编号", source.ownCode());
                values.put("原平台分组", source.groupPaths());
                String orgPath = resolveOrgPath(values);
                if (!"未分组".equals(orgPath)) values.put("历史分组", orgPath.substring(orgPath.lastIndexOf('/') + 1).strip());
                String id = java.util.UUID.randomUUID().toString();
                mapper.insertSourceVehicle(who, id, source.plateNo(), encode(values));
                local = new LinkedVehicle(id, source.plateNo(), externalId, orgPath, source.terminalNo(), source.plateNo());
                added++;
            } else if (!local.sourcePlateNo().equals(source.plateNo())) {
                throw new BusinessFault("SOURCE_VEHICLE_CONFLICT", "原站车辆 ID 与本地车牌不一致，请核对档案。");
            }
            linked += mapper.linkArchivedReports(who, local.vehicleId(), externalId, local.sourcePlateNo());
            result.add(local);
        }
        return new VehicleImport(List.copyOf(result), added, linked);
    }

    public BusinessPageVo readReport(RequestIdentity who, String kind, LocalDate from, LocalDate through, BusinessQueryBo query) {
        var page = mapper.sourceReports(who, kind, from, through, query.value("车辆"), query.offset(), query.pageSize());
        var rows = page.rows().stream().map(item -> {
            var row = decode(item.json());
            row.remove("_sourceVehicle");
            row.put("_id", item.date() + "|" + item.ordinal());
            row.put("快照日期", item.date());
            return row;
        }).toList();
        return new BusinessPageVo(rows, page.total(), query.page(), query.pageSize());
    }

    public List<SignalCoverageDay> signalCoverage(RequestIdentity who, LocalDate from, LocalDate through) {
        long firstEpoch = from.atStartOfDay(BEIJING).toEpochSecond();
        long endEpoch = through.plusDays(1).atStartOfDay(BEIJING).toEpochSecond();
        var vehicles = linkedVehicles(who);
        var byId = new LinkedHashMap<String, String>();
        for (var v : vehicles) byId.put(v.vehicleId(), v.plateNo());

        record Acc(String vehicleId, String plateNo, LocalDate date, Set<String> systems, long rows, long minutes) {}
        var table = new LinkedHashMap<String, Acc>();
        var confirmed = new LinkedHashMap<String, Map<String, Integer>>();
        for (var item : mapper.signalDaySystems(who, firstEpoch, endEpoch)) {
            LocalDate date = LocalDate.ofEpochDay(item.dayEpoch());
            String key = item.vehicleId() + "|" + date;
            String plate = byId.getOrDefault(item.vehicleId(), item.vehicleId());
            var acc = table.computeIfAbsent(key, unused -> new Acc(
                    item.vehicleId(), plate, date, new java.util.TreeSet<>(), 0L, 0L));
            acc.systems().add(item.systemName());
            table.put(key, new Acc(acc.vehicleId(), acc.plateNo(), acc.date(), acc.systems(), acc.rows(), acc.minutes() + item.minuteCount()));
        }
        for (var receipt : mapper.signalChunkReceipts(who, from, through)) {
            String key = receipt.vehicleId() + "|" + receipt.date();
            var values = decode(receipt.json());
            if ("signal-sync".equals(receipt.kind())) confirmed.put(key, confirmedCounts(values));
            var acc = table.get(key);
            if (acc == null) {
                acc = new Acc(receipt.vehicleId(), receipt.plateNo(), receipt.date(), new java.util.TreeSet<>(), 0L, 0L);
            }
            long addRows = 0L;
            if (values.get("syncedSystems") instanceof Map<?, ?> sysMap) {
                for (var entry : sysMap.entrySet()) {
                    acc.systems().add(Objects.toString(entry.getKey()));
                    if (entry.getValue() instanceof Number n) addRows += n.longValue();
                }
            } else if (values.get("systems") instanceof List<?> sysList) {
                for (Object s : sysList) {
                    try {
                        acc.systems().add(DbcSystem.resolve(Objects.toString(s, "")).path());
                    } catch (RuntimeException ignored) {}
                }
                if (values.get("rows") instanceof Number n) addRows += n.longValue();
            }
            table.put(key, new Acc(acc.vehicleId(), acc.plateNo(), acc.date(), acc.systems(), acc.rows() + addRows, acc.minutes()));
        }
        return table.entrySet().stream()
                .map(entry -> {
                    var a = entry.getValue();
                    return new SignalCoverageDay(a.vehicleId(), a.plateNo(), a.date(), List.copyOf(a.systems()),
                            a.rows(), a.minutes(), confirmed.getOrDefault(entry.getKey(), Map.of()));
                })
                .toList();
    }

    public List<SignalCoverageDay> verifiedSignalCoverage(
            RequestIdentity who, LocalDate from, LocalDate through, String vehicleId) {
        return mapper.verifiedSignalReceipts(who, from, through, vehicleId).stream().map(receipt -> {
            var confirmed = confirmedCounts(decode(receipt.json()));
            long rows = confirmed.values().stream().mapToLong(Integer::longValue).sum();
            return new SignalCoverageDay(receipt.vehicleId(), receipt.plateNo(), receipt.date(),
                    List.copyOf(confirmed.keySet()), rows, 0, confirmed);
        }).toList();
    }

    private static Map<String, Integer> confirmedCounts(Map<String, Object> receipt) {
        var counts = new TreeMap<String, Integer>();
        if (receipt.get("confirmedSystems") instanceof Map<?, ?> systems) {
            systems.forEach((path, count) -> {
                if (path instanceof String name && count instanceof Integer rows && rows >= 0) counts.put(name, rows);
            });
        }
        return counts;
    }

    /** 分块导入单车单日（1..4 个选中子系统）的按分钟 gzip 压缩信号到 gb2_original_signal_minute，与业务报表完全隔离。 */
    @Transactional
    public Receipt importSignalChunk(
            RequestIdentity who,
            String vehicleId,
            LocalDate day,
            List<String> systems,
            int totalRows,
            List<SignalMinuteBlock> blocks) {
        if (systems == null || systems.isEmpty() || systems.size() > 4) {
            throw invalid("单次分块须包含 1 至 4 个整车子系统。");
        }
        if (day == null || !day.isBefore(LocalDate.now(BEIJING))) {
            throw invalid("整车子系统历史信号请选择已结束的北京时间日期。");
        }
        Long owner = mapper.lockSignalVehicleOwner(who.tenantId(), vehicleId);
        if (owner == null) throw invalid("未找到待同步车辆。");
        var storage = new RequestIdentity(who.tenantId(), owner, who.userId());
        var allowed = linkedVehicles(who).stream()
                .filter(v -> v.vehicleId().equals(vehicleId))
                .findFirst()
                .orElseThrow(() -> invalid("仅允许向已绑定原平台车辆 ID 的本地车辆导入信号。"));
        var targetPaths = new java.util.LinkedHashSet<String>();
        for (String s : systems) {
            targetPaths.add(DbcSystem.resolve(Objects.toString(s, "")).path());
        }
        long dayStart = day.atStartOfDay(BEIJING).toEpochSecond();
        long dayEnd = day.plusDays(1).atStartOfDay(BEIJING).toEpochSecond();
        if (totalRows < 0 || totalRows > 200_000 || blocks == null || targetPaths.size() != systems.size()) {
            throw invalid("信号分块缺少完整记录数、块列表或包含重复的子系统。");
        }

        Map<String, List<SignalMinuteInput>> bySystem = new LinkedHashMap<>();
        Map<String, Integer> rowsBySystem = new LinkedHashMap<>();
        Map<String, Set<Long>> minutesBySystem = new LinkedHashMap<>();
        int countSum = 0;
        for (var block : blocks) {
            if (block == null || block.systemName() == null) throw invalid("子系统信号分块无效。");
            String systemPath = DbcSystem.resolve(block.systemName()).path();
            if (!targetPaths.contains(systemPath)) throw invalid("信号块包含未选择的子系统：" + block.systemName());
            if (block.minuteEpoch() < dayStart || block.minuteEpoch() >= dayEnd || block.minuteEpoch() % 60 != 0) {
                throw invalid("信号分钟时间戳超出所选日期或未按分钟对齐。");
            }
            if (!minutesBySystem.computeIfAbsent(systemPath, unused -> new HashSet<>()).add(block.minuteEpoch())) {
                throw invalid("同一子系统包含重复的分钟信号块。");
            }
            if (block.rowCount() < 1 || block.rowCount() > totalRows - countSum) throw invalid("信号分钟记录数无效。");
            byte[] sec = signalBytes(block.secondIndexB64());
            byte[] payload = signalBytes(block.payloadB64());
            if (sec.length != block.rowCount()) throw invalid("信号分钟索引与声明行数不一致。");
            validateSignalPayload(allowed, block.minuteEpoch(), sec, payload);
            countSum += sec.length;
            rowsBySystem.merge(systemPath, sec.length, Integer::sum);
            bySystem.computeIfAbsent(systemPath, unused -> new ArrayList<>())
                    .add(new SignalMinuteInput(block.minuteEpoch(), sec, payload));
        }
        if (countSum != totalRows) throw invalid("信号分钟索引总数与声明总行数不一致。");
        String existingJson = mapper.lockSignalReceipt(storage, "signal-sync", allowed.vehicleId(), day);
        Map<String, Object> receiptState = existingJson == null ? new TreeMap<>() : new TreeMap<>(decode(existingJson));
        @SuppressWarnings("unchecked")
        var syncedMap = receiptState.get("syncedSystems") instanceof Map<?, ?> prev
                ? new TreeMap<String, Object>((Map<String, Object>) prev)
                : new TreeMap<String, Object>();
        var confirmed = confirmedCounts(receiptState);
        boolean hadAllTarget = confirmed.keySet().containsAll(targetPaths);
        if (hadAllTarget) return new Receipt(totalRows, 0, 1);
        for (var entry : bySystem.entrySet()) {
            if (!confirmed.containsKey(entry.getKey())) {
                mapper.upsertSignalMinutes(storage, allowed.vehicleId(), entry.getKey(), entry.getValue());
            }
        }
        for (String path : targetPaths) {
            int rows = rowsBySystem.getOrDefault(path, 0);
            syncedMap.putIfAbsent(path, rows);
            if (confirmed.putIfAbsent(path, rows) == null) syncedMap.put(path, rows);
        }
        receiptState.put("syncedSystems", syncedMap);
        receiptState.put("confirmedSystems", confirmed);
        mapper.upsertSignalChunkReceipt(storage, "signal-sync", allowed.vehicleId(), day, encode(receiptState));
        int receiptRows = targetPaths.stream().mapToInt(confirmed::get).sum();
        return new Receipt(receiptRows, 1, 0);
    }

    private static byte[] signalBytes(String encoded) {
        try {
            return Base64.getDecoder().decode(Objects.toString(encoded, ""));
        } catch (IllegalArgumentException error) {
            throw invalid("信号分钟块编码无效。");
        }
    }

    private void validateSignalPayload(LinkedVehicle vehicle, long minute, byte[] seconds, byte[] payload) {
        try (var gzip = new GZIPInputStream(new ByteArrayInputStream(payload))) {
            byte[] decoded = gzip.readNBytes(MAX_SIGNAL_MINUTE_BYTES + 1);
            if (decoded.length > MAX_SIGNAL_MINUTE_BYTES) throw invalid("信号分钟解压后超出大小限制。");
            try (var lines = new String(decoded, StandardCharsets.UTF_8).lines()) {
                var rows = lines.iterator();
                for (byte second : seconds) {
                    if (second < 0 || second > 59 || !rows.hasNext()) throw invalid("信号分钟秒索引或行数无效。");
                    var row = json.readTree(rows.next());
                    String time = SIGNAL_TIME.format(Instant.ofEpochSecond(minute + second));
                    if (row == null || !row.isObject() || !row.path("dataTime").asText().startsWith(time) ||
                            (!row.path("carNo").asText().isBlank() && !row.path("carNo").asText().equals(vehicle.sourcePlateNo()))) {
                        throw invalid("信号记录的车辆或时间与分钟索引不一致。");
                    }
                }
                if (rows.hasNext()) throw invalid("信号分钟块包含多余记录。");
            }
        } catch (IOException error) {
            throw invalid("信号分钟压缩内容无法读取。");
        }
    }

    private List<Map<String, Object>> read(byte[] workbook, Format format, int expected) {
        var rows = new ArrayList<Map<String, Object>>();
        var listener = new AnalysisEventListener<Map<Integer, String>>() {
            @Override
            public void invokeHeadMap(Map<Integer, String> values, AnalysisContext context) {
                if (values.size() != format.headings().size()) throw invalid("原站导出的列数不匹配。");
                for (int i = 0; i < format.headings().size(); i++) {
                    if (!format.headings().get(i).equals(values.get(i))) {
                        throw invalid("原站表头不匹配，请选择对应的报表和原始导出文件。");
                    }
                }
            }

            @Override
            public void invoke(Map<Integer, String> values, AnalysisContext context) {
                if (values.values().stream().allMatch(value -> value == null || value.isBlank())) return;
                if (rows.size() >= expected) throw invalid("文件记录数超过输入的原站记录数。");
                if (values.keySet().stream().anyMatch(index -> index >= format.headings().size())) {
                    throw invalid("文件含有原站表头之外的数据。");
                }
                var row = new TreeMap<String, Object>();
                for (int i = 0; i < format.headings().size(); i++) {
                    String column = format.headings().get(i);
                    row.put(DISPLAY.getOrDefault(column, column), values.get(i));
                }
                String vehicle = Objects.toString(row.get("车辆"), "").strip();
                if (vehicle.isBlank()) throw invalid("文件中有车辆名称为空的记录。");
                row.put("_sourceVehicle", vehicle);
                rows.add(row);
            }

            @Override
            public void doAfterAllAnalysed(AnalysisContext context) {}
        };
        try {
            FastExcel.read(new ByteArrayInputStream(workbook), listener).headRowNumber(1).sheet(0).doRead();
        } catch (RuntimeException exception) {
            for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
                if (cause instanceof BusinessFault fault) throw fault;
            }
            throw invalid("无法读取文件，请上传原站导出的 XLSX 文件。");
        }
        if (rows.size() != expected) throw invalid("文件内有 " + rows.size() + " 条记录，与原站记录数不一致。");
        return rows;
    }

    private boolean sameRows(List<String> existing, List<Map<String, Object>> incoming) {
        if (existing.size() != incoming.size()) return false;
        var before = existing.stream().map(this::decode).map(this::canonical).sorted().toList();
        return before.equals(incoming.stream().map(this::canonical).sorted().toList());
    }

    private boolean sameDailyRows(List<String> existing, List<Map<String, Object>> incoming) {
        if (existing.size() != incoming.size()) return false;
        var before = existing.stream().map(this::decode).map(this::canonicalDaily).sorted().toList();
        return before.equals(incoming.stream().map(this::canonicalDaily).sorted().toList());
    }

    private String canonicalDaily(Map<String, Object> row) {
        var normalized = new TreeMap<String, Object>();
        row.forEach((key, value) -> {
            if (IGNORED_META.contains(key) || value == null) return;
            normalized.put(key, normalizeJsonValue(value));
        });
        return encode(normalized);
    }

    private Object normalizeJsonValue(Object value) {
        if (value instanceof Number number) {
            try {
                return new BigDecimal(number.toString()).stripTrailingZeros().toPlainString();
            } catch (NumberFormatException ignored) {
                return number.toString();
            }
        }
        if (value instanceof String text) return text.strip();
        return value;
    }

    private String canonical(Map<String, Object> row) {
        var normalized = new TreeMap<String, Object>();
        row.forEach((key, value) -> {
            // The workbook parser trims surrounding whitespace; earlier imports retained it.
            String text = Objects.toString(value, "").strip();
            if (NUMERIC.contains(key) && !text.isBlank()) {
                try {
                    text = new BigDecimal(text).stripTrailingZeros().toPlainString();
                } catch (NumberFormatException ignored) {
                    // Source cells may contain the site's placeholder for an unknown reading.
                }
            }
            normalized.put(key, text);
        });
        return encode(normalized);
    }

    private String encode(Map<String, Object> row) {
        try {
            return json.writeValueAsString(row);
        } catch (JsonProcessingException exception) {
            throw invalid("无法保存原站记录。");
        }
    }

    private Map<String, Object> decode(String row) {
        try {
            var node = json.readTree(row);
            if (node.isTextual()) node = json.readTree(node.asText());
            return json.convertValue(node, ROW);
        } catch (JsonProcessingException | IllegalArgumentException exception) {
            throw invalid("无法读取已有归档。");
        }
    }

    private static LocalDate parseDate(Object value) {
        String text = Objects.toString(value, "");
        try {
            if (text.length() >= 10) return LocalDate.parse(text.substring(0, 10));
        } catch (DateTimeParseException ignored) {
            // Report dates and timestamps use the same ISO date prefix.
        }
        throw invalid("文件含有无法识别的日期。");
    }

    private static Format format(String archive, String dateColumn, String headings) {
        return new Format(archive, dateColumn, Arrays.asList(headings.split("\\|")));
    }

    private static BusinessFault invalid(String message) {
        return new BusinessFault("SOURCE_SYNC_INVALID", message);
    }
}
