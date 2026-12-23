package com.wisdommotor.gbos.service.business.telemetry;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.SignalSampleWindow;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper.Key;
import com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper.Minute;
import com.wisdommotor.gbos.service.business.support.FaultCodeCatalog;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.zip.GZIPInputStream;
import java.util.function.Function;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class OriginalHistoryService {
    private static final String SOURCE = "ORIGINAL_GBOS";
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final Set<String> REPORTS = Set.of("alarm-stat", "energy", "charge", "fault");
    private static final TypeReference<Map<String, Object>> OBJECT = new TypeReference<>() {};
    private static final TypeReference<Map<String, String>> SIGNAL_NAMES = new TypeReference<>() {};
    private final OriginalHistoryMapper mapper;
    private final ObjectMapper json;
    private final Map<String, String> signalNames;

    public OriginalHistoryService(OriginalHistoryMapper mapper, ObjectMapper json) {
        this.mapper = mapper;
        this.json = json;
        this.signalNames = loadSignalNames(json);
    }

    private static Map<String, String> loadSignalNames(ObjectMapper json) {
        if (json == null) return Map.of();
        try (InputStream stream = OriginalHistoryService.class.getResourceAsStream("/original-signal-names.json")) {
            if (stream == null) return Map.of();
            return Map.copyOf(json.readValue(stream, SIGNAL_NAMES));
        } catch (IOException error) {
            throw new IllegalStateException("无法加载原 G-BOS 信号名称映射", error);
        }
    }

    public boolean supportsReport(String kind) {
        return REPORTS.contains(kind);
    }

    /** Keep a single page and total even when both the archive and current records match. */
    public BusinessPageVo combined(BusinessQueryBo query,
                                   Function<BusinessQueryBo, BusinessPageVo> archived,
                                   Function<BusinessQueryBo, BusinessPageVo> current) {
        var history = archived.apply(query);
        if (history.total() == 0) return current.apply(query);
        long skip = Math.max(0, query.offset() - history.total());
        int needed = query.pageSize() - history.rows().size();
        int nextPage = Math.toIntExact(skip / query.pageSize()) + 1;
        int firstIndex = (int) (skip % query.pageSize());
        var next = new BusinessQueryBo(nextPage, query.pageSize(), query.filters());
        var live = current.apply(next);
        var summary = new LinkedHashMap<String, Object>(live.summary());
        summary.put("importedHistory", true);
        if (needed == 0 || live.total() == 0)
            return new BusinessPageVo(history.rows(), history.total() + live.total(), query.page(),
                    query.pageSize(), summary);

        List<Map<String, Object>> rows = new ArrayList<>(history.rows());
        append(rows, live.rows(), firstIndex, needed);
        if (rows.size() < query.pageSize() && (long) nextPage * query.pageSize() < live.total()) {
            var following = current.apply(new BusinessQueryBo(nextPage + 1, query.pageSize(), query.filters()));
            append(rows, following.rows(), 0, query.pageSize() - rows.size());
        }
        return new BusinessPageVo(rows, history.total() + live.total(), query.page(), query.pageSize(), summary);
    }

    private static void append(List<Map<String, Object>> target, List<Map<String, Object>> rows,
                               int start, int limit) {
        if (start < rows.size()) target.addAll(rows.subList(start, Math.min(start + limit, rows.size())));
    }

    private record Pick(Key key, int ordinal, int second) {}

    /** 在已有报告授权范围内查找对应原站信号归档。 */
    public List<String> vehiclesWithSignals(RequestIdentity who, String system, List<String> vehicles,
                                            List<QueryWindow> windows) {
        return mapper.vehiclesWithSignals(who, system, vehicles, windows);
    }

    public BusinessPageVo signals(RequestIdentity who, String incomingSystem, BusinessQueryBo query) {
        String system = DbcSystem.resolve(incomingSystem).path();
        QueryWindow window = QueryWindow.from(query.filters());
        long from = ceilingSecond(window.from()), to = ceilingSecond(window.to());
        long first = Math.floorDiv(from, 60) * 60, end = Math.floorDiv(to - 1, 60) * 60 + 60;
        var minutes = mapper.minutes(who, system, query.value("vehicleId"), first, end);
        long total = 0;
        List<Pick> selected = new ArrayList<>();
        int offset = 0;
        while (offset < minutes.size()) {
            long minute = minutes.get(offset).key().minute();
            int next = offset + 1;
            while (next < minutes.size() && minutes.get(next).key().minute() == minute) next++;
            var group = minutes.subList(offset, next);
            long count = 0;
            for (Minute block : group) {
                if (minute >= from && minute + 60 <= to) {
                    count += block.seconds().length;
                } else {
                    for (byte second : block.seconds()) {
                        int sec = Byte.toUnsignedInt(second);
                        if (minute + sec >= from && minute + sec < to) count++;
                    }
                }
            }
            if (selected.size() < query.pageSize() && total + count > query.offset()) {
                var candidates = new ArrayList<Pick>();
                for (Minute block : group) {
                    for (int index = 0; index < block.seconds().length; index++) {
                        int second = Byte.toUnsignedInt(block.seconds()[index]);
                        if (minute + second >= from && minute + second < to)
                            candidates.add(new Pick(block.key(), index, second));
                    }
                }
                candidates.sort(Comparator.comparingInt(Pick::second).reversed()
                        .thenComparing(item -> item.key().vehicle()).thenComparingInt(Pick::ordinal));
                int start = (int) Math.max(0, query.offset() - total);
                int last = Math.min(candidates.size(), start + query.pageSize() - selected.size());
                selected.addAll(candidates.subList(start, last));
            }
            total += count;
            offset = next;
        }

        return page(query, readSignals(who, system, selected), total);
    }

    /** 按分钟块顺序全量解码目标车辆区间内的逐秒样本（用于 1 Hz 能量积分与行程物理分析），避免全量驻留内存。 */
    public int streamFullSeconds(
            RequestIdentity who, String system, String vehicleId, QueryWindow window,
            java.util.function.Consumer<List<Map<String, Object>>> chunkConsumer) {
        return readSeconds(who, system, vehicleId, window, chunkConsumer, null);
    }

    /** Resolve the same column names as the report, keeping only the requested numeric column. */
    public int streamSignal(RequestIdentity who, String system, String vehicleId, QueryWindow window,
                            String field, java.util.function.BiConsumer<Long,Object> sink) {
        var codes = signalNames.entrySet().stream().filter(e -> field.equals(e.getValue()))
                .map(Map.Entry::getKey).sorted().toList();
        return readSeconds(who, system, vehicleId, window, rows -> {
            for (var row : rows) {
                Object value = row.get(field);
                for (String code : codes) {
                    if (value != null) break;
                    value = row.get(code);
                }
                sink.accept(((Number)row.get("_epochSec")).longValue()*1000L, value);
            }
        }, columns(field, codes));
    }

    private static Set<String> columns(String field, List<String> codes) {
        var selected = new HashSet<>(codes);
        selected.add(field);
        return selected;
    }

    // Read only the selected columns, preserving both wrapped and plain JSON records.
    static Map<String,Object> project(ObjectMapper mapper, String line, Set<String> selected) {
        try (var parser = mapper.createParser(line)) {
            var first = parser.nextToken();
            if (first == com.fasterxml.jackson.core.JsonToken.VALUE_STRING) {
                line = parser.getText();
            } else if (first != com.fasterxml.jackson.core.JsonToken.START_OBJECT) {
                throw new IllegalStateException("归档记录格式错误");
            } else {
                return selectedFields(parser, selected);
            }
        } catch (IOException ex) { throw new IllegalStateException("信号归档读取失败", ex); }
        try (var inner = mapper.createParser(line)) {
            if (inner.nextToken() != com.fasterxml.jackson.core.JsonToken.START_OBJECT)
                throw new IllegalStateException("归档记录格式错误");
            return selectedFields(inner, selected);
        } catch (IOException ex) { throw new IllegalStateException("信号归档读取失败", ex); }
    }

    private static Map<String,Object> selectedFields(com.fasterxml.jackson.core.JsonParser parser,
                                                     Set<String> selected) throws IOException {
        var result = new HashMap<String,Object>(4);
        while (parser.nextToken() == com.fasterxml.jackson.core.JsonToken.FIELD_NAME) {
            String name = parser.currentName();
            parser.nextToken();
            if (selected.contains(name)) result.put(name, parser.readValueAs(Object.class));
            else parser.skipChildren();
        }
        if (parser.currentToken() != com.fasterxml.jackson.core.JsonToken.END_OBJECT)
            throw new IllegalStateException("信号归档不完整");
        return result;
    }

    private int readSeconds(
            RequestIdentity who,
            String system,
            String vehicleId,
            QueryWindow window,
            java.util.function.Consumer<List<Map<String, Object>>> chunkConsumer, Set<String> selected) {
        boolean strict = selected != null;
        if (vehicleId == null || vehicleId.isBlank()) return 0;
        long from = ceilingSecond(window.from()), to = ceilingSecond(window.to());
        long first = Math.floorDiv(from, 60) * 60, end = Math.floorDiv(to - 1, 60) * 60 + 60;
        var minuteBlocks = new ArrayList<>(mapper.minuteIndex(who, system, List.of(vehicleId), first, end));
        if (minuteBlocks.isEmpty()) return 0;
        minuteBlocks.sort(Comparator.comparingLong(m -> m.key().minute()));

        int delivered = 0;
        final int batchSize = strict ? 120 : 720;
        for (int start = 0; start < minuteBlocks.size(); start += batchSize) {
            var slice = minuteBlocks.subList(start, Math.min(start + batchSize, minuteBlocks.size()));
            var keys = slice.stream().map(Minute::key).distinct().toList();
            var rawPayloads = strict ? mapper.signalBlocks(who, system, keys) : mapper.payloads(who, system, keys);
            var rows = new ArrayList<Map<String, Object>>();
            for (Minute block : slice) {
                byte[] gz = rawPayloads.get(block.key());
                byte[] secs = block.seconds();
                if (gz == null || secs == null) {
                    if (strict) throw new IllegalStateException("信号归档块缺失");
                    continue;
                }
                var lines = unpack(gz);
                if (strict && lines.size() != secs.length) throw new IllegalStateException("信号归档索引不完整");
                for (int ordinal = 0; ordinal < Math.min(secs.length, lines.size()); ordinal++) {
                    long secEpoch = block.key().minute() + Byte.toUnsignedInt(secs[ordinal]);
                    if (secEpoch < from || secEpoch >= to) continue;
                    var row = strict ? project(json, lines.get(ordinal), selected) : decode(lines.get(ordinal));
                    row.put("_epochSec", secEpoch);
                    rows.add(row);
                }
            }
            rows.sort(Comparator.comparingLong(r -> ((Number) r.get("_epochSec")).longValue()));
            if (!rows.isEmpty()) {
                delivered += rows.size();
                chunkConsumer.accept(rows);
            }
        }
        return delivered;
    }

    /** Sample the decoded archive across active minutes, prioritizing populated vehicles and capturing intra-minute changes. */
    public List<Map<String, Object>> signalSamples(RequestIdentity who, String system, List<String> vehicles,
                                                    QueryWindow window) {
        if (vehicles.isEmpty()) return List.of();
        long from = ceilingSecond(window.from()), to = ceilingSecond(window.to());
        long first = Math.floorDiv(from, 60) * 60, end = Math.floorDiv(to - 1, 60) * 60 + 60;
        var allowed = Set.copyOf(vehicles);

        record MinuteSecond(int ordinal, int second, long absolute) {}
        record VehicleMinutes(String vehicleId, int totalSeconds, TreeMap<Long, byte[]> byMinute) {}

        // Keep the compact minute index until sampling selects a minute to decode.
        Map<String, TreeMap<Long, byte[]>> grouped = new LinkedHashMap<>();
        Map<String, Integer> counts = new HashMap<>();
        for (Minute block : mapper.minuteIndex(who, system, vehicles, first, end)) {
            String vid = block.key().vehicle();
            if (!allowed.contains(vid) || block.seconds() == null) continue;
            long minute = block.key().minute();
            int count = 0;
            for (byte second : block.seconds()) {
                long absolute = minute + Byte.toUnsignedInt(second);
                if (absolute >= from && absolute < to) count++;
            }
            if (count == 0) continue;
            var minutes = grouped.computeIfAbsent(vid, unused -> new TreeMap<>());
            if (minutes.putIfAbsent(minute, block.seconds()) == null) counts.merge(vid, count, Integer::sum);
        }
        if (grouped.isEmpty()) return List.of();

        List<VehicleMinutes> ranked = grouped.entrySet().stream()
                .map(e -> new VehicleMinutes(e.getKey(), counts.getOrDefault(e.getKey(), 0), e.getValue()))
                .sorted(Comparator.comparingInt(VehicleMinutes::totalSeconds).reversed()
                        .thenComparing(VehicleMinutes::vehicleId))
                .toList();

        int m = ranked.size();
        List<Pick> selected = new ArrayList<>();
        for (int rank = 0; rank < m; rank++) {
            VehicleMinutes vm = ranked.get(rank);
            int minuteBudget;
            int secondsPerMinute;
            if (m == 1) {
                minuteBudget = 360;
                secondsPerMinute = 2;
            } else if (m <= 8) {
                minuteBudget = Math.max(20, Math.min(120, 480 / m));
                secondsPerMinute = 2;
            } else if (rank < 3) {
                minuteBudget = 100;
                secondsPerMinute = 2;
            } else if (rank < 6) {
                minuteBudget = 50;
                secondsPerMinute = 2;
            } else {
                minuteBudget = Math.max(2, Math.min(8, 120 / Math.max(1, m - 6)));
                secondsPerMinute = 1;
            }

            List<Map.Entry<Long, byte[]>> mins = new ArrayList<>(vm.byMinute().entrySet());
            List<Map.Entry<Long, byte[]>> chosenMins;
            if (mins.size() <= minuteBudget) {
                chosenMins = mins;
            } else {
                chosenMins = new ArrayList<>(minuteBudget);
                Set<Integer> seenIdx = new HashSet<>();
                for (int i = 0; i < minuteBudget; i++) {
                    int idx = (int) Math.round(i * (mins.size() - 1.0) / (minuteBudget - 1.0));
                    if (seenIdx.add(idx)) chosenMins.add(mins.get(idx));
                }
            }

            for (var entry : chosenMins) {
                int effectiveSecsPerMin = m == 1
                        ? Math.min(60, Math.max(secondsPerMinute, 720 / Math.max(1, chosenMins.size())))
                        : secondsPerMinute;
                Key key = new Key(vm.vehicleId(), entry.getKey());
                List<MinuteSecond> secs = new ArrayList<>();
                byte[] offsets = entry.getValue();
                for (int index = 0; index < offsets.length; index++) {
                    int second = Byte.toUnsignedInt(offsets[index]);
                    long absolute = entry.getKey() + second;
                    if (absolute >= from && absolute < to) secs.add(new MinuteSecond(index, second, absolute));
                }
                secs.sort(Comparator.comparingLong(MinuteSecond::absolute));
                if (secs.size() <= effectiveSecsPerMin) {
                    for (MinuteSecond ms : secs) selected.add(new Pick(key, ms.ordinal(), ms.second()));
                } else if (effectiveSecsPerMin <= 1) {
                    MinuteSecond ms = secs.getLast();
                    selected.add(new Pick(key, ms.ordinal(), ms.second()));
                } else {
                    Set<Integer> seenIdx = new HashSet<>();
                    for (int i = 0; i < effectiveSecsPerMin; i++) {
                        int idx = (int) Math.round(i * (secs.size() - 1.0) / (effectiveSecsPerMin - 1.0));
                        if (seenIdx.add(idx)) {
                            MinuteSecond ms = secs.get(idx);
                            selected.add(new Pick(key, ms.ordinal(), ms.second()));
                        }
                    }
                }
            }
        }
        selected.sort(Comparator.comparingLong((Pick p) -> p.key().minute() + p.second())
                .thenComparing(p -> p.key().vehicle()));
        return readSignals(who, system, selected).stream()
                .map(this::toReportSignalSample)
                .toList();
    }

    private Map<String, Object> toReportSignalSample(Map<String, Object> raw) {
        var row = new LinkedHashMap<String, Object>(raw.size());
        for (var entry : raw.entrySet()) {
            String key = entry.getKey();
            Object val = entry.getValue();
            if ("数据时间".equals(key)) {
                row.put(key, java.time.LocalDateTime.parse(String.valueOf(val).replace(' ', 'T'))
                        .atZone(ZONE).toInstant());
                continue;
            }
            String readable = signalNames.get(key);
            if (readable != null) {
                row.putIfAbsent(readable, val);
            } else {
                row.put(key, val);
            }
        }
        return row;
    }

    public record OperationCounts(
            long totalSamples,
            Map<String, Long> byVehicle,
            Map<LocalDate, Long> byDate,
            Map<Integer, Long> byBjHour,
            Map<LocalDate, Set<String>> vehiclesByDate) {}

    /** Fast metadata-only scan of minute second_index without decompressing payloads. */
    public OperationCounts operationCounts(
            RequestIdentity who, String system, List<String> vehicles, QueryWindow window) {
        if (vehicles.isEmpty()) {
            return new OperationCounts(0L, Map.of(), Map.of(), Map.of(), Map.of());
        }
        long from = ceilingSecond(window.from()), to = ceilingSecond(window.to());
        long first = Math.floorDiv(from, 60) * 60, end = Math.floorDiv(to - 1, 60) * 60 + 60;
        var allowed = Set.copyOf(vehicles);
        long total = 0L;
        Map<String, Long> byVehicle = new HashMap<>();
        Map<LocalDate, Long> byDate = new TreeMap<>();
        Map<Integer, Long> byHour = new HashMap<>();
        Map<LocalDate, Set<String>> vehiclesByDate = new TreeMap<>();
        for (Minute block : mapper.minuteIndex(who, system, vehicles, first, end)) {
            String vid = block.key().vehicle();
            if (!allowed.contains(vid)) continue;
            byte[] seconds = block.seconds();
            if (seconds == null) continue;
            for (byte secondByte : seconds) {
                long absolute = block.key().minute() + Byte.toUnsignedInt(secondByte);
                if (absolute < from || absolute >= to) continue;
                total++;
                byVehicle.merge(vid, 1L, Long::sum);
                var zdt = Instant.ofEpochSecond(absolute).atZone(ZONE);
                LocalDate date = zdt.toLocalDate();
                byDate.merge(date, 1L, Long::sum);
                byHour.merge(zdt.getHour(), 1L, Long::sum);
                vehiclesByDate.computeIfAbsent(date, unused -> new LinkedHashSet<>()).add(vid);
            }
        }
        return new OperationCounts(total, byVehicle, byDate, byHour, vehiclesByDate);
    }

    private List<Map<String, Object>> readSignals(RequestIdentity who, String system, List<Pick> selected) {
        var blocks = new java.util.HashMap<Key, byte[]>();
        var keys = selected.stream().map(Pick::key).distinct().toList();
        for (int offset = 0; offset < keys.size(); offset += 600)
            blocks.putAll(mapper.payloads(who, system, keys.subList(offset, Math.min(offset + 600, keys.size()))));
        var unpacked = blocks.entrySet().stream().collect(java.util.stream.Collectors.toMap(
                Map.Entry::getKey, entry -> unpack(entry.getValue())));
        List<Map<String, Object>> result = new ArrayList<>();
        for (Pick item : selected) {
            Map<String, Object> row = decode(unpacked.get(item.key()).get(item.ordinal()));
            row.put("_id", item.key().vehicle() + "|" + item.key().minute() + "|" + item.ordinal());
            row.put("vehicleId", item.key().vehicle());
            row.put("车牌号", row.remove("carNo"));
            row.put("生产序号", row.remove("productCode"));
            row.put("数据时间", row.remove("dataTime"));
            row.put("source", SOURCE);
            result.add(row);
        }
        return result;
    }

    public record Daily(String vehicleId, LocalDate date, Map<String, Object> values) {}
    public record KindDaily(String vehicleId, String kind, LocalDate date, int ordinal, Map<String, Object> values) {}

    public List<Daily> dailyFacts(RequestIdentity who, String kind, List<String> vehicles, QueryWindow window) {
        if (vehicles.isEmpty()) return List.of();
        var allowed = Set.copyOf(vehicles);
        var from = window.from().atZone(ZONE).toLocalDate();
        var to = window.to().minusNanos(1).atZone(ZONE).toLocalDate().plusDays(1);
        return mapper.report(who, kind, vehicles.size() == 1 ? vehicles.getFirst() : "", from, to).stream()
                .filter(row -> allowed.contains(row.vehicle()))
                .map(row -> new Daily(row.vehicle(), row.date(), decode(row.json())))
                .filter(row -> matchesWindow(kind, row.date(), row.values(), window))
                .toList();
    }

    public KindDaily factRow(RequestIdentity who, String kind, String vehicleId, LocalDate date, int ordinal) {
        if (vehicleId == null || vehicleId.isBlank() || date == null || ordinal <= 0) return null;
        var row = mapper.reportRow(who, kind, vehicleId, date, ordinal);
        return row == null ? null : new KindDaily(row.vehicle(), kind, row.date(), row.ordinal(), decode(row.json()));
    }

    public List<KindDaily> dailyFactsBatch(
            RequestIdentity who, List<String> kinds, List<String> vehicles, QueryWindow window) {
        if (kinds.isEmpty() || vehicles.isEmpty()) return List.of();
        var allowed = Set.copyOf(vehicles);
        var from = window.from().atZone(ZONE).toLocalDate();
        var to = window.to().minusNanos(1).atZone(ZONE).toLocalDate().plusDays(1);
        return mapper.dailyReportsByVehicles(who, kinds, vehicles, from, to).stream()
                .filter(row -> allowed.contains(row.vehicle()))
                .map(row -> new KindDaily(row.vehicle(), row.kind(), row.date(), row.ordinal(), decode(row.json())))
                .filter(row -> matchesWindow(row.kind(), row.date(), row.values(), window))
                .toList();
    }

    /** 读取已绑定本地车辆的原平台归档明细（source-running / source-alarm-events / source-offline）。 */
    public List<KindDaily> sourceFacts(
            RequestIdentity who, String kind, List<String> vehicles, LocalDate from, LocalDate through) {
        if (vehicles.isEmpty() || through.isBefore(from)) return List.of();
        var allowed = Set.copyOf(vehicles);
        String target = vehicles.size() == 1 ? vehicles.getFirst() : "";
        return mapper.sourceReportsForRegistered(who, kind, from, through, target).stream()
                .filter(row -> allowed.contains(row.vehicle()))
                .map(row -> new KindDaily(row.vehicle(), kind, row.date(), row.ordinal(), decode(row.json())))
                .toList();
    }

    private static boolean matchesWindow(
            String kind, LocalDate date, Map<String, Object> values, QueryWindow window) {
        if (kind.equals("energy") || kind.equals("alarm-stat")) {
            Instant start = date.atStartOfDay(ZONE).toInstant();
            return !start.isBefore(window.from())
                    && !date.plusDays(1).atStartOfDay(ZONE).toInstant().isAfter(window.to());
        }
        Object raw = values.get(kind.equals("fault") ? "fromTime" : "startTime");
        if (!(raw instanceof String timestamp) || timestamp.isBlank()) return false;
        Instant time = java.time.LocalDateTime.parse(timestamp.replace(' ', 'T')).atZone(ZONE).toInstant();
        return !time.isBefore(window.from()) && time.isBefore(window.to());
    }

    public BusinessPageVo report(RequestIdentity who, String kind, BusinessQueryBo query) {
        if (!REPORTS.contains(kind)) throw new BusinessFault("QUERY_INVALID", "该报表没有原 G-BOS 数据");
        QueryWindow window = QueryWindow.from(query.filters());
        var from = window.from().atZone(ZONE).toLocalDate();
        var to = window.to().minusNanos(1).atZone(ZONE).toLocalDate().plusDays(1);
        var report = mapper.report(who, kind, query.value("vehicleId"), from, to).stream().map(item -> {
            var row = decode(item.json());
            row.put("_id", item.date() + "|" + item.ordinal());
            row.put("_vehicleId", item.vehicle());
            row.put("归档日期", item.date());
            row.put("source", SOURCE);
            if ("fault".equals(kind)) {
                if ("1".equals(String.valueOf(row.get("energyType")))) {
                    row.put("energyType", "纯电动");
                }
                String fCode = String.valueOf(row.getOrDefault("faultCode", "")).trim();
                String resolved = FaultCodeCatalog.resolveDescription(fCode, String.valueOf(row.getOrDefault("faultName", "")));
                if (!resolved.isBlank()) row.put("faultName", resolved);
            }
            for (String key : List.of("searchValue", "createBy", "updateBy", "params", "acceptLanguage", "vehicleIds"))
                row.remove(key);
            return row;
        }).filter(row -> matchesReport(row, kind, query)).toList();
        int start = (int) Math.min(query.offset(), report.size());
        return page(query, report.subList(start, Math.min(start + query.pageSize(), report.size())), report.size());
    }

    private static boolean matchesReport(Map<String, Object> row, String kind, BusinessQueryBo query) {
        String org = query.value("组织名称");
        if (!org.isEmpty() && !org.equals(row.get("deptName"))) return false;
        return switch (kind) {
            case "charge" -> matches(row, "chargeType", query.value("充电类型"));
            case "fault" -> matches(row, "faultLevel", query.value("故障等级"))
                    && matches(row, "faultType", query.value("故障类型").replace("故障", ""))
                    && durationMatches(row.get("duration"), query.value("持续时长 >="));
            case "alarm-stat" -> query.value("报警等级").isBlank()
                    && matchesAlarm(row, query.value("报警类型"));
            default -> true;
        };
    }

    private static boolean matches(Map<String, Object> row, String field, String criterion) {
        return criterion.isEmpty() || String.valueOf(row.get(field)).contains(criterion);
    }

    private static boolean matchesAlarm(Map<String, Object> row, String type) {
        return type.isEmpty() || row.entrySet().stream().anyMatch(entry -> entry.getKey().endsWith("_name")
                && String.valueOf(entry.getValue()).contains(type));
    }

    private static boolean durationMatches(Object duration, String minimum) {
        if (minimum.isBlank()) return true;
        try {
            return new java.math.BigDecimal(String.valueOf(duration)).compareTo(new java.math.BigDecimal(minimum)) >= 0;
        } catch (NumberFormatException error) {
            return false;
        }
    }

    private static BusinessPageVo page(BusinessQueryBo query, List<Map<String, Object>> rows, long total) {
        return new BusinessPageVo(rows, total, query.page(), query.pageSize());
    }

    private static long ceilingSecond(java.time.Instant instant) {
        return instant.getEpochSecond() + (instant.getNano() == 0 ? 0 : 1);
    }

    private static List<String> unpack(byte[] bytes) {
        try (var reader = new BufferedReader(new InputStreamReader(
                new GZIPInputStream(new ByteArrayInputStream(bytes)), StandardCharsets.UTF_8))) {
            var rows = new ArrayList<String>();
            String line;
            while ((line = reader.readLine()) != null) rows.add(line);
            return rows;
        } catch (IOException error) {
            throw new IllegalStateException("原 G-BOS 信号归档无法解压", error);
        }
    }

    private Map<String, Object> decode(String line) {
        try {
            var node = json.readTree(line);
            if (node.isTextual()) node = json.readTree(node.asText());
            return json.convertValue(node, OBJECT);
        } catch (IOException | IllegalArgumentException error) {
            throw new IllegalStateException("原 G-BOS 归档记录无法读取", error);
        }
    }
}
