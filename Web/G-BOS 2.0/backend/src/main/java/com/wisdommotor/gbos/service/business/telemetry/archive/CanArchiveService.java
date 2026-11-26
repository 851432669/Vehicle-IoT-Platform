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
import java.util.HexFormat;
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

    public CanArchiveService(CanArchiveMapper mapper, CanArchiveStorage storage, ObjectMapper json,
                             BusinessDocuments documents, PlatformTransactionManager transactions,
                             CanArchiveProperties properties) {
        this.mapper = mapper;
        this.storage = storage;
        this.json = json;
        this.documents = documents;
        this.transactions = new TransactionTemplate(transactions);
        this.properties = properties;
    }

    public Segment archive(RequestIdentity who, String vehicle, String protocol, Instant minute) {
        var end = sealedMinute(minute);
        var frames = hot(who, vehicle, protocol, minute, end, false);
        var existing = mapper.segments(who, vehicle, protocol, minute, end);
        if (!existing.isEmpty()) {
            Segment segment = existing.getFirst();
            if (frames.isEmpty() || sameRows(frames, read(segment))) return segment;
            throw new BusinessFault("ARCHIVE_CHANGED", "该时段已有归档，本地记录发生变化");
        }
        if (frames.isEmpty()) throw new BusinessFault("ARCHIVE_EMPTY", "该时段没有模拟帧");
        byte[] compressed = encode(frames);
        String checksum = digest(compressed);
        String key = "prod/telemetry-can/v1/" + keyPart(who.tenantId()) + "/" + who.deptId() + "/"
                + keyPart(vehicle) + "/" + keyPart(protocol) + "/" + minute.getEpochSecond() + "-" + checksum + ".json.zst";
        var segment = new Segment(minute, key, checksum, frames.size(), compressed.length);
        storage.put(key, compressed);
        if (!sameRows(frames, read(segment))) throw corrupt();
        mapper.record(who, vehicle, protocol, segment);
        return segment;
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

    /** 首次验收只允许移除显式标记的试点帧，其他车辆和业务查询明细不动。 */
    public int prunePilot(RequestIdentity who, String vehicle, String protocol, Instant minute) {
        if (!properties.pruneEnabled()) throw new BusinessFault("ARCHIVE_PRUNE_DISABLED", "归档清理尚未启用");
        var end = sealedMinute(minute);
        var segments = mapper.segments(who, vehicle, protocol, minute, end);
        if (segments.isEmpty()) throw new BusinessFault("ARCHIVE_REQUIRED", "请先完成 COS 归档");
        var stored = read(segments.getFirst());
        if (stored.stream().anyMatch(frame -> !frame.eventKey().startsWith(PILOT_PREFIX))) {
            throw new BusinessFault("ARCHIVE_PRUNE_SCOPE", "本阶段仅清理归档验收用模拟帧");
        }
        return transactions.execute(status -> {
            var live = hot(who, vehicle, protocol, minute, end, true);
            if (live.isEmpty()) return 0;
            if (!sameRows(live, stored)) throw new BusinessFault("ARCHIVE_CHANGED", "该时段本地帧与 COS 不一致");
            int removed = mapper.removeVerifiedFrames(who, vehicle, protocol, stored.stream().map(CanArchiveFrame::eventKey).toList());
            if (removed != stored.size()) throw new IllegalStateException("归档删除行数不一致");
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
        return left.stream().map(CanArchiveFrame::receipt).toList().equals(right.stream().map(CanArchiveFrame::receipt).toList());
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
