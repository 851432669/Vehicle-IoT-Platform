package com.wisdommotor.gbos.service.business.telemetry.archive;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.luben.zstd.ZstdInputStreamNoFinalizer;
import com.github.luben.zstd.ZstdOutputStreamNoFinalizer;
import com.wisdommotor.gbos.config.business.CanArchiveProperties;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanArchiveFrame;
import com.wisdommotor.gbos.mapper.business.telemetry.CanArchiveMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanArchiveMapper.Segment;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;
import java.util.List;
import java.util.Map;

@Service
@ConditionalOnProperty(name = "gbos.can-archive.enabled", havingValue = "true")
public class CanArchiveService {
    private static final int FRAME_LIMIT = 4_096;
    private static final int COMPRESSED_LIMIT = 8 * 1024 * 1024;
    private static final String PILOT_PREFIX = "can-archive-pilot-";
    private static final TypeReference<List<CanArchiveFrame>> FRAME_LIST = new TypeReference<>() {};
    private final CanArchiveMapper mapper;
    private final CanArchiveStorage storage;
    private final ObjectMapper json;
    private final BusinessDocuments documents;
    private final TransactionTemplate transactions;
    private final CanArchiveProperties properties;
    private final FleetService fleet;
    private final CanReceptionMapper reception;

    public CanArchiveService(CanArchiveMapper mapper, CanArchiveStorage storage, ObjectMapper json,
                             BusinessDocuments documents, PlatformTransactionManager transactions,
                             CanArchiveProperties properties, FleetService fleet, CanReceptionMapper reception) {
        this.mapper = mapper;
        this.storage = storage;
        this.json = json;
        this.documents = documents;
        this.transactions = new TransactionTemplate(transactions);
        this.properties = properties;
        this.fleet = fleet;
        this.reception = reception;
    }

    public Segment archive(RequestIdentity who, String vehicle, String protocol, Instant minute) {
        var end = sealedMinute(minute);
        var frames = hot(who, vehicle, protocol, minute, end, false);
        Segment previous = mapper.manifest(who, vehicle, protocol, minute, false);
        if (frames.isEmpty()) {
            if (previous != null) return previous;
            throw new BusinessFault("ARCHIVE_EMPTY", "该时段没有接收帧");
        }
        var merged = new HashMap<String, CanArchiveFrame>();
        if (previous != null) {
            read(previous).forEach(frame -> merged.put(frame.eventKey().toLowerCase(Locale.ROOT), frame));
        }
        for (var frame : frames) {
            var older = merged.put(frame.eventKey().toLowerCase(Locale.ROOT), frame);
            if (older != null && !sameFrame(older, frame)) throw changed();
        }
        if (merged.size() > FRAME_LIMIT) throw new BusinessFault("ARCHIVE_SEGMENT_TOO_LARGE", "该车辆单分钟帧数超过归档上限");
        var contents = merged.values().stream()
                .sorted(Comparator.comparing((CanArchiveFrame frame) -> Instant.parse(frame.receivedAt())).reversed()
                        .thenComparing(CanArchiveFrame::eventKey, String.CASE_INSENSITIVE_ORDER))
                .toList();
        byte[] compressed = encode(contents);
        String checksum = digest(compressed);
        String key = "prod/telemetry-can/v1/" + keyPart(who.tenantId()) + "/" + who.deptId() + "/"
                + keyPart(vehicle) + "/" + keyPart(protocol) + "/" + minute.getEpochSecond() + "-" + checksum + ".json.zst";
        var segment = new Segment(minute, key, checksum, contents.size(), compressed.length);
        if (previous != null && previous.equals(segment)) return previous;
        storage.put(key, compressed);
        if (!sameRows(contents, read(segment))) throw corrupt();
        return transactions.execute(status -> {
            fleet.lockForReference(who, vehicle);
            if (!Objects.equals(previous, mapper.manifest(who, vehicle, protocol, minute, true))
                    || !sameRows(frames, hot(who, vehicle, protocol, minute, end, true))) throw changed();
            mapper.record(who, vehicle, protocol, segment);
            return segment;
        });
    }

    public BusinessPageVo history(RequestIdentity who, BusinessQueryBo query) {
        String vehicle = query.value("vehicleId"), protocol = query.value("protocolId");
        if (vehicle.isEmpty() || protocol.isEmpty()) throw new BusinessFault("QUERY_INVALID", "请选择车辆和协议版本");
        QueryWindow window = QueryWindow.from(query.filters());
        var first = window.from().truncatedTo(ChronoUnit.MINUTES);
        var last = window.to().minusNanos(1).truncatedTo(ChronoUnit.MINUTES).plusSeconds(60);
        var result = new ArrayList<Map<String, Object>>();
        long total = 0;
        long skip = query.offset();
        for (Segment segment : mapper.segments(who, vehicle, protocol, first, last)) {
            boolean full = !segment.minute().isBefore(window.from()) && !segment.minute().plusSeconds(60).isAfter(window.to());
            if (full && (skip >= segment.frames() || result.size() == query.pageSize())) {
                total += segment.frames();
                skip = Math.max(0, skip - segment.frames());
                continue;
            }
            var frames = read(segment);
            for (var frame : frames) {
                var time = Instant.parse(frame.receivedAt());
                if (time.isBefore(window.from()) || !time.isBefore(window.to())) continue;
                total++;
                if (skip > 0) {
                    skip--;
                    continue;
                }
                if (result.size() < query.pageSize()) {
                    var row = frame.receipt();
                    row.put("decoded", documents.parseItems(row.remove("decoded_json")));
                    result.add(row);
                }
            }
        }
        return new BusinessPageVo(result, total, query.page(), query.pageSize());
    }

    public BusinessPageVo eventReceipt(RequestIdentity who, BusinessQueryBo query) {
        String event = query.value("eventKey");
        Segment segment = mapper.eventSegment(who, query.value("vehicleId"), query.value("protocolId"), event);
        if (segment == null) return new BusinessPageVo(List.of(), 0, query.page(), query.pageSize());
        var found = read(segment).stream().filter(frame -> frame.eventKey().equalsIgnoreCase(event))
                .findFirst().orElseThrow(this::corrupt);
        var row = found.receipt();
        row.put("decoded", documents.parseItems(row.remove("decoded_json")));
        return new BusinessPageVo(query.offset() == 0 ? List.of(row) : List.of(), 1, query.page(), query.pageSize());
    }

    public int prunePilot(RequestIdentity who, String vehicle, String protocol, Instant minute) {
        return prune(who, vehicle, protocol, minute, true);
    }

    public int pruneVerified(RequestIdentity who, String vehicle, String protocol, Instant minute) {
        return pruneVerified(who, vehicle, protocol, minute, Instant.now());
    }

    int pruneVerified(RequestIdentity who, String vehicle, String protocol, Instant minute, Instant now) {
        if (!reception.archivedReplayEnabled()) throw new BusinessFault("ARCHIVE_REPLAY_DISABLED", "归档重传校验尚未启用");
        if (sealedMinute(minute).plusSeconds(600).isAfter(now))
            throw new BusinessFault("QUERY_INVALID", "仅清理超过十分钟的完整分钟");
        return prune(who, vehicle, protocol, minute, false);
    }

    private int prune(RequestIdentity who, String vehicle, String protocol, Instant minute, boolean pilotOnly) {
        if (!properties.pruneEnabled()) throw new BusinessFault("ARCHIVE_PRUNE_DISABLED", "归档清理尚未启用");
        var end = sealedMinute(minute);
        Segment segment = mapper.manifest(who, vehicle, protocol, minute, false);
        if (segment == null) throw new BusinessFault("ARCHIVE_REQUIRED", "请先完成 COS 归档");
        var stored = new HashMap<String, CanArchiveFrame>();
        for (var frame : read(segment)) {
            if (pilotOnly && (!frame.source().equals("SIMULATION") || !frame.eventKey().startsWith(PILOT_PREFIX)))
                throw new BusinessFault("ARCHIVE_PRUNE_SCOPE", "该段包含非试点帧");
            stored.put(frame.eventKey(), frame);
        }
        return transactions.execute(status -> {
            fleet.lockForReference(who, vehicle);
            if (!segment.equals(mapper.manifest(who, vehicle, protocol, minute, true))) throw changed();
            var live = hot(who, vehicle, protocol, minute, end, true);
            if (live.isEmpty()) return 0;
            if (live.stream().anyMatch(frame -> !sameFrame(frame, stored.get(frame.eventKey())))) throw changed();
            if (reception.archivedReplayEnabled()) mapper.retainEventFingerprints(who, vehicle, minute, live);
            int removed = mapper.removeVerifiedFrames(who, vehicle, protocol, live.stream().map(CanArchiveFrame::eventKey).toList());
            if (removed != live.size()) throw new IllegalStateException("归档删除行数不一致");
            return removed;
        });
    }

    private List<CanArchiveFrame> hot(RequestIdentity who, String vehicle, String protocol, Instant from, Instant to, boolean lock) {
        var frames = mapper.hot(who, vehicle, protocol, from, to, FRAME_LIMIT + 1, lock);
        if (frames.size() > FRAME_LIMIT) throw new BusinessFault("ARCHIVE_SEGMENT_TOO_LARGE", "该车辆单分钟帧数超过归档上限");
        return frames;
    }

    private Instant sealedMinute(Instant minute) {
        if (minute == null || !minute.equals(minute.truncatedTo(ChronoUnit.MINUTES))
                || minute.plusSeconds(70).isAfter(Instant.now())) {
            throw new BusinessFault("QUERY_INVALID", "归档起点必须是已结束的接收分钟");
        }
        return minute.plusSeconds(60);
    }

    private boolean sameRows(List<CanArchiveFrame> left, List<CanArchiveFrame> right) {
        if (left.size() != right.size()) return false;
        for (int i = 0; i < left.size(); i++) {
            if (!sameFrame(left.get(i), right.get(i))) return false;
        }
        return true;
    }

    private boolean sameFrame(CanArchiveFrame left, CanArchiveFrame right) {
        return right != null && Objects.equals(left.terminalId(), right.terminalId()) && left.receipt().equals(right.receipt());
    }

    private BusinessFault changed() {
        return new BusinessFault("ARCHIVE_CHANGED", "归档期间该分钟记录发生变化，请重新归档");
    }

    private byte[] encode(List<CanArchiveFrame> frames) {
        var bytes = new ByteArrayOutputStream();
        try (var codec = new ZstdOutputStreamNoFinalizer(bytes, 1)) {
            json.writeValue(codec, frames);
        } catch (IOException e) {
            throw new IllegalStateException("CAN 归档压缩失败", e);
        }
        if (bytes.size() > COMPRESSED_LIMIT) throw new BusinessFault("ARCHIVE_SEGMENT_TOO_LARGE", "压缩归档超过单对象上限");
        return bytes.toByteArray();
    }

    private List<CanArchiveFrame> read(Segment segment) {
        byte[] bytes = storage.get(segment.key());
        if (bytes.length != segment.bytes() || bytes.length > COMPRESSED_LIMIT
                || !digest(bytes).equals(segment.sha256())) throw corrupt();
        try (var codec = new ZstdInputStreamNoFinalizer(new ByteArrayInputStream(bytes))) {
            var frames = json.readValue(codec, FRAME_LIST);
            if (frames.size() != segment.frames()) throw corrupt();
            return frames;
        } catch (IOException e) {
            throw new IllegalStateException("CAN 归档解压失败", e);
        }
    }

    private String keyPart(String value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private String digest(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private BusinessFault corrupt() {
        return new BusinessFault("ARCHIVE_CHECKSUM_FAILED", "COS 归档校验失败");
    }
}
