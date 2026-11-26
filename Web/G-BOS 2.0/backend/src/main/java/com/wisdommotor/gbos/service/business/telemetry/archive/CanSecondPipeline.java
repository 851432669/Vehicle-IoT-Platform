package com.wisdommotor.gbos.service.business.telemetry.archive;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.luben.zstd.Zstd;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.*;
import com.wisdommotor.gbos.mapper.business.telemetry.CanSecondMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
import java.util.TreeMap;

@Service
@EnableScheduling
@ConditionalOnProperty(name = "gbos.can-seconds.enabled", havingValue = "true")
public class CanSecondPipeline {
    private final CanSecondMapper mapper;
    private final SignalMapper legacy;
    private final BusinessDocuments documents;
    private final ObjectMapper json;
    private final CanSecondArchive archive;
    private final Instant activated = Instant.now();
    private final long retainSeconds;
    private final Path disk;
    private final long reserveBytes;
    private volatile long diskCheckMillis;
    private volatile boolean diskAvailable;

    public CanSecondPipeline(CanSecondMapper mapper, SignalMapper legacy, BusinessDocuments documents,
                             ObjectMapper json, ObjectProvider<CanSecondArchive> archive,
                             @Value("${gbos.can-seconds.retain-seconds:600}") long retainSeconds,
                             @Value("${gbos.can-seconds.disk-path:/app}") String disk,
                             @Value("${gbos.can-seconds.disk-reserve-bytes:0}") long reserveBytes) {
        this.mapper = mapper;
        this.legacy = legacy;
        this.documents = documents;
        this.json = json;
        this.archive = archive.getIfAvailable();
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

    private Sample legacySample(RequestIdentity who, Key key) {
        Sample sample = Sample.empty();
        Instant second = Instant.ofEpochSecond(key.second());
        for (var row : legacy.query(who.tenantId(), who.deptId(), key.system(), key.vehicle(),
                second, second.plusSeconds(1), 1, 0)) {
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

        var hot = mapper.read(who, selected.stream().filter(Selected::hot).map(Selected::key).toList(), false);
        var metadata = mapper.vehicles(who, selected.stream().map(row -> row.key().vehicle()).distinct().toList());
        var readObjects = new HashMap<Segment, Map<Long, String>>();
        var rows = new ArrayList<Map<String, Object>>();
        for (var item : selected) {
            Key key = item.key();
            Sample sample;
            if (item.hot()) {
                sample = decode(CanSecondCompression.unpack(hot.get(key).payload()));
            } else if (item.archive() != null) {
                sample = decode(readObjects.computeIfAbsent(item.archive(), archive::read).get(key.second()));
            } else {
                sample = legacySample(who, key);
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
        return new BusinessPageVo(rows, total, query.page(), query.pageSize());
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

    private byte[] pack(Sample sample) {
        try {
            return Zstd.compress(json.writeValueAsBytes(sample), 1);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("CAN 秒快照无法压缩", error);
        }
    }
}
