package com.wisdommotor.gbos.service.business.telemetry.archive;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.luben.zstd.Zstd;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.protocol.DbcSystem;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.SignalSampleWindow;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.*;
import com.wisdommotor.gbos.mapper.business.telemetry.CanSecondMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;

@Service
@EnableScheduling
@ConditionalOnProperty(name = "gbos.can-seconds.enabled", havingValue = "true")
public class CanSecondPipeline {
    private final CanSecondMapper mapper;
    private final SignalMapper legacy;
    private final BusinessDocuments documents;
    private final ObjectMapper json;
    private final CanSecondArchive archive;
    private final FleetService fleet;
    private final CanReceptionMapper reception;
    private final TransactionTemplate transactions;
    private final Instant activated = Instant.now();
    private final long retainSeconds;
    private final Path disk;
    private final long reserveBytes;
    private volatile long diskCheckMillis;
    private volatile boolean diskAvailable;

    public CanSecondPipeline(CanSecondMapper mapper, SignalMapper legacy, BusinessDocuments documents,
                             ObjectMapper json, ObjectProvider<CanSecondArchive> archive, FleetService fleet,
                             CanReceptionMapper reception, PlatformTransactionManager manager,
                             @Value("${gbos.can-seconds.retain-seconds:600}") long retainSeconds,
                             @Value("${gbos.can-seconds.disk-path:/app}") String disk,
                             @Value("${gbos.can-seconds.disk-reserve-bytes:0}") long reserveBytes) {
        this.mapper = mapper;
        this.legacy = legacy;
        this.documents = documents;
        this.json = json;
        this.archive = archive.getIfAvailable();
        this.fleet = fleet;
        this.reception = reception;
        this.transactions = new TransactionTemplate(manager);
        this.retainSeconds = retainSeconds;
        this.disk = Path.of(disk);
        this.reserveBytes = reserveBytes;
    }

    public boolean hasDiskBudget() {
        if (reserveBytes <= 0) return true;
        long now = System.currentTimeMillis();
        if (now - diskCheckMillis >= 1_000) checkDisk(now);
        return diskAvailable;
    }

    private synchronized void checkDisk(long now) {
        if (now - diskCheckMillis < 1_000) return;
        try {
            diskAvailable = Files.getFileStore(disk).getUsableSpace() >= reserveBytes;
        } catch (IOException error) {
            diskAvailable = false;
        }
        diskCheckMillis = now;
    }

    /** 与原帧使用同一接收事务，车锁保证同车几批同时上报也只生成一行。 */
    public void merge(RequestIdentity who, Collection<Change> changes) {
        if (changes.isEmpty()) return;
        var grouped = new LinkedHashMap<Key, List<Change>>();
        for (Change change : changes) grouped.computeIfAbsent(change.key(), key -> new ArrayList<>()).add(change);

        var present = mapper.read(who, grouped.keySet(), true);
        var revised = new ArrayList<Stored>(grouped.size());
        var now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        var cold = new HashMap<Bucket, Map<Long, String>>();
        for (var entry : grouped.entrySet()) {
            Key key = entry.getKey();
            Stored live = present.get(key);
            Sample current = live == null ? initial(who, key, now, cold) : decode(CanSecondCompression.unpack(live.payload()));
            for (Change change : entry.getValue()) current = current.merge(change);
            revised.add(new Stored(key, pack(current), now));
        }
        mapper.save(who, revised);
    }

    private Sample initial(RequestIdentity who, Key key, Instant now, Map<Bucket, Map<Long, String>> cold) {
        if (key.second() <= now.minusSeconds(retainSeconds).getEpochSecond() && archive != null) {
            var bucket = new Bucket(who.tenantId(), who.deptId(), key.vehicle(), key.system(), key.minute());
            var contents = cold.computeIfAbsent(bucket, candidate -> {
                Segment segment = mapper.manifest(candidate, true);
                return segment == null ? Map.of() : archive.read(segment);
            });
            if (contents.containsKey(key.second())) return decode(contents.get(key.second()));
        }
        return key.second() < activated.getEpochSecond() ? legacySample(who, key) : Sample.empty();
    }

    public record LegacyArchiveResult(int seconds, int removedFacts) {}

    /** 将旧格式明细折叠到现有 COS 秒段，只有回读一致后才可移除 MySQL 明细。 */
    public LegacyArchiveResult archiveLegacy(RequestIdentity who, String systemPath, String vehicle, Instant minute,
                                             boolean prune) {
        if (archive == null) throw new BusinessFault("ARCHIVE_REQUIRED", "COS 归档尚未启用");
        if (prune && (!archive.pruningEnabled() || !reception.archivedReplayEnabled()))
            throw new BusinessFault("ARCHIVE_PRUNE_DISABLED", "归档清理和重传校验尚未启用");
        if (!minute.equals(minute.truncatedTo(ChronoUnit.MINUTES))
                || minute.plusSeconds(60 + retainSeconds).isAfter(Instant.now()))
            throw new BusinessFault("QUERY_INVALID", "仅归档超过本地保留时间的完整分钟");
        String system = DbcSystem.resolve(systemPath).path();
        var bucket = new Bucket(who.tenantId(), who.deptId(), vehicle, system, minute.getEpochSecond());
        var facts = legacy.legacyMinute(who.tenantId(), who.deptId(), system, vehicle, minute, false);
        var previous = mapper.manifest(bucket, false);
        if (facts.isEmpty()) return new LegacyArchiveResult(previous == null ? 0 : Long.bitCount(previous.mask()), 0);
        if (prune && facts.stream().anyMatch(fact -> !fact.source().equals("SIMULATION")))
            throw new BusinessFault("ARCHIVE_PRUNE_SCOPE", "该分钟含非模拟数据");

        var samples = new TreeMap<Long, Sample>();
        for (var fact : facts) {
            long second = fact.at().getEpochSecond();
            var key = new Key(vehicle, system, second);
            var change = new Change(key, fact.at(), fact.event(), fact.source(), documents.decode(documents.unpack(fact.values())));
            samples.put(second, samples.getOrDefault(second, Sample.empty()).merge(change));
        }
        if (previous != null) archive.read(previous).forEach((second, payload) -> samples.merge(second, decode(payload), Sample::merge));
        var contents = new TreeMap<Long, String>();
        samples.forEach((second, sample) -> contents.put(second, encode(sample)));
        Instant updated = previous == null ? minute : previous.sourceUpdated();
        var segment = archive.writeVerified(bucket, previous, contents, updated);
        return transactions.execute(status -> {
            fleet.lockForReference(who, vehicle);
            if (!Objects.equals(previous, mapper.manifest(bucket, true))
                    || !facts.equals(legacy.legacyMinute(who.tenantId(), who.deptId(), system, vehicle, minute, true)))
                throw new BusinessFault("ARCHIVE_CHANGED", "归档期间该分钟记录发生变化，请重新归档");
            mapper.publish(segment);
            int removed = prune ? legacy.removeLegacyMinute(who.tenantId(), who.deptId(), system, vehicle, minute) : 0;
            if (prune && removed != facts.size()) throw new IllegalStateException("旧信号归档清理行数不一致");
            return new LegacyArchiveResult(contents.size(), removed);
        });
    }

    private Map<Segment, Map<Long, String>> prefetchSegments(List<Segment> segments) {
        if (segments.isEmpty()) return Map.of();
        if (segments.size() == 1) {
            Segment only = segments.getFirst();
            return Map.of(only, archive.read(only));
        }
        var loaded = new ConcurrentHashMap<Segment, Map<Long, String>>(segments.size());
        var limiter = new Semaphore(16);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<?>> futures = new ArrayList<>(segments.size());
            for (Segment segment : segments) {
                futures.add(
                        executor.submit(
                                () -> {
                                    limiter.acquire();
                                    try {
                                        loaded.put(segment, archive.read(segment));
                                    } finally {
                                        limiter.release();
                                    }
                                    return null;
                                }));
            }
            for (Future<?> future : futures) {
                future.get();
            }
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("CAN 秒归档并发读取被中断", error);
        } catch (ExecutionException error) {
            if (error.getCause() instanceof RuntimeException runtime) throw runtime;
            if (error.getCause() instanceof Error err) throw err;
            throw new IllegalStateException("CAN 秒归档读取失败", error.getCause());
        }
        return loaded;
    }

    private Sample legacySample(RequestIdentity who, Key key) {
        Instant second = Instant.ofEpochSecond(key.second());
        return legacySample(key, legacy.query(who.tenantId(), who.deptId(), key.system(), key.vehicle(),
                second, second.plusSeconds(1), 1, 0));
    }

    private Sample legacySample(Key key, List<Map<String, Object>> facts) {
        Sample sample = Sample.empty();
        for (var row : facts) {
            String fields = documents.unpack(String.valueOf(row.get("values_json")));
            sample = sample.merge(new Change(key, ((Timestamp) row.get("recorded_at")).toInstant(),
                    String.valueOf(row.get("event_key")), String.valueOf(row.get("source")), documents.decode(fields)));
        }
        return sample;
    }

    private static final class MinuteRows {
        long hotMask;
        long legacyMask;
        Segment segment;
    }

    private record Selected(Key key, boolean hot, Segment archive) {}
    private record ReportBucket(String vehicle, long start) {}

    /** 每辆车独立取各时间切片中最新的一秒，读取时沿用热数据、归档、旧明细的优先顺序。 */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> reportSamples(RequestIdentity who, String system, List<String> vehicles,
                                                    SignalSampleWindow sampling) {
        if (vehicles.isEmpty()) return List.of();
        var selected = new HashMap<ReportBucket, Selected>();
        for (var key : legacy.reportSampleKeys(who.tenantId(), who.deptId(), system, vehicles, sampling)) {
            selectReportSample(selected, sampling, new Selected(key, false, null));
        }

        long from = sampling.fromSecond(), to = sampling.toSecond();
        if (archive != null) {
            long first = Math.floorDiv(from, 60) * 60;
            long end = Math.floorDiv(to - 1, 60) * 60 + 60;
            for (var segment : mapper.archives(who, system, vehicles, first, end)) {
                long minute = segment.bucket().minute();
                long remaining = segment.mask() & mask(minute, from, to);
                while (remaining != 0) {
                    long second = minute + (Long.SIZE - 1 - Long.numberOfLeadingZeros(remaining));
                    var key = new Key(segment.bucket().vehicle(), system, second);
                    selectReportSample(selected, sampling, new Selected(key, false, segment));
                    remaining &= ~mask(minute, sampling.bucketStart(second), second + 1);
                }
            }
        }

        for (var key : mapper.reportHotKeys(who, system, vehicles, sampling)) {
            selectReportSample(selected, sampling, new Selected(key, true, null));
        }
        var samples = selected.values().stream()
                .sorted(Comparator.comparingLong((Selected item) -> item.key().second())
                        .thenComparing(item -> item.key().vehicle()))
                .toList();

        var window = sampling.window();
        var legacyKeys = samples.stream()
                .filter(item -> !item.hot() && item.archive() == null).map(Selected::key).toList();
        var legacyFacts = new HashMap<Key, List<Map<String, Object>>>();
        for (var row : legacy.readSamples(who.tenantId(), who.deptId(), system,
                window.from(), window.to(), legacyKeys)) {
            long second = ((Timestamp) row.get("recorded_at")).toInstant().getEpochSecond();
            var key = new Key(String.valueOf(row.get("vehicle_id")), system, second);
            legacyFacts.computeIfAbsent(key, unused -> new ArrayList<>()).add(row);
        }
        return readSelected(who, samples, legacyFacts);
    }

    private void selectReportSample(Map<ReportBucket, Selected> selected, SignalSampleWindow sampling, Selected item) {
        var key = item.key();
        var bucket = new ReportBucket(key.vehicle(), sampling.bucketStart(key.second()));
        var current = selected.get(bucket);
        if (current == null || key.second() >= current.key().second()) selected.put(bucket, item);
    }

    @Transactional(readOnly = true)
    public BusinessPageVo query(RequestIdentity who, String system, BusinessQueryBo query, QueryWindow window) {
        String vehicle = query.value("vehicleId");
        long from = window.from().getEpochSecond(), to = ceil(window.to());
        var minutes = new TreeMap<Long, TreeMap<String, MinuteRows>>(Comparator.reverseOrder());
        for (var key : legacy.sampleKeys(who.tenantId(), who.deptId(), system, vehicle, window.from(), window.to())) {
            minute(minutes, key.minute(), key.vehicle()).legacyMask |= bit(key);
        }
        for (var key : mapper.hotKeys(who, system, vehicle, from, to)) {
            minute(minutes, key.minute(), key.vehicle()).hotMask |= bit(key);
        }
        if (archive != null) {
            long first = Math.floorDiv(from, 60) * 60;
            long end = Math.floorDiv(to - 1, 60) * 60 + 60;
            for (var segment : mapper.archives(who, system, vehicle, first, end)) {
                minute(minutes, segment.bucket().minute(), segment.bucket().vehicle()).segment = segment;
            }
        }

        var selected = new ArrayList<Selected>();
        long total = 0, skip = query.offset();
        for (var entry : minutes.entrySet()) {
            long minute = entry.getKey();
            var vehicles = entry.getValue();
            long within = mask(minute, from, to);
            long count = 0;
            for (var row : vehicles.values()) count += Long.bitCount((row.hotMask | row.legacyMask | archiveMask(row)) & within);
            total += count;
            if (count <= skip || selected.size() == query.pageSize()) {
                skip = Math.max(0, skip - count);
                continue;
            }
            for (int tick = 59; tick >= 0 && selected.size() < query.pageSize(); tick--) {
                long bit = 1L << tick;
                if ((within & bit) == 0) continue;
                for (var candidate : vehicles.entrySet()) {
                    var row = candidate.getValue();
                    if (((row.hotMask | row.legacyMask | archiveMask(row)) & bit) == 0) continue;
                    if (skip > 0) {
                        skip--;
                        continue;
                    }
                    selected.add(new Selected(new Key(candidate.getKey(), system, minute + tick),
                            (row.hotMask & bit) != 0, (archiveMask(row) & bit) == 0 ? null : row.segment));
                    if (selected.size() == query.pageSize()) break;
                }
            }
        }

        return new BusinessPageVo(readSelected(who, selected, null), total, query.page(), query.pageSize());
    }

    private List<Map<String, Object>> readSelected(RequestIdentity who, List<Selected> selected,
                                                   Map<Key, List<Map<String, Object>>> legacyFacts) {
        var hot = mapper.read(who, selected.stream().filter(Selected::hot).map(Selected::key).toList(), false);
        var metadata = mapper.vehicles(who, selected.stream().map(row -> row.key().vehicle()).distinct().toList());
        var readObjects = prefetchSegments(selected.stream().filter(item -> !item.hot())
                .map(Selected::archive).filter(Objects::nonNull).distinct().toList());
        var rows = new ArrayList<Map<String, Object>>();
        for (var item : selected) {
            Key key = item.key();
            Sample sample;
            if (item.hot()) {
                sample = decode(CanSecondCompression.unpack(hot.get(key).payload()));
            } else if (item.archive() != null) {
                sample = decode(readObjects.get(item.archive()).get(key.second()));
            } else {
                if (legacyFacts != null && !legacyFacts.containsKey(key)) continue;
                sample = legacyFacts == null ? legacySample(who, key) : legacySample(key, legacyFacts.get(key));
            }
            var row = new LinkedHashMap<String, Object>();
            sample.fields().forEach((name, value) -> row.put(name, value.value()));
            row.put("_id", key.vehicle() + "|" + Instant.ofEpochSecond(key.second()));
            row.put("vehicleId", key.vehicle());
            var info = metadata.getOrDefault(key.vehicle(), Map.of());
            row.put("车牌号", info.get("plate_no"));
            row.put("生产序号", info.get("serial_no"));
            row.put("数据时间", Instant.ofEpochSecond(key.second()));
            row.put("source", sample.source());
            rows.add(row);
        }
        return rows;
    }

    private MinuteRows minute(TreeMap<Long, TreeMap<String, MinuteRows>> minutes, long minute, String vehicle) {
        return minutes.computeIfAbsent(minute, ignored -> new TreeMap<>()).computeIfAbsent(vehicle, ignored -> new MinuteRows());
    }

    private long archiveMask(MinuteRows row) {
        return row.segment == null ? 0 : row.segment.mask();
    }

    private long bit(Key key) {
        return 1L << (key.second() - key.minute());
    }

    private long mask(long minute, long from, long to) {
        int first = (int) Math.max(0, Math.min(60, from - minute));
        int last = (int) Math.max(0, Math.min(60, to - minute));
        return ((1L << last) - 1) & ~((1L << first) - 1);
    }

    private long ceil(Instant value) {
        return value.getEpochSecond() + (value.getNano() == 0 ? 0 : 1);
    }

    private Sample decode(String packed) {
        try {
            return json.readerFor(Sample.class).with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
                    .readValue(packed);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("CAN 秒快照无法读取", error);
        }
    }

    private String encode(Sample sample) {
        try {
            return json.writeValueAsString(sample);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("CAN 秒快照无法编码", error);
        }
    }

    private byte[] pack(Sample sample) {
        try {
            return Zstd.compress(json.writeValueAsBytes(sample), 1);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("CAN 秒快照无法压缩", error);
        }
    }
}
