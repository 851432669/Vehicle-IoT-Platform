package com.wisdommotor.gbos.service.business.telemetry.archive;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.luben.zstd.ZstdInputStreamNoFinalizer;
import com.github.luben.zstd.ZstdOutputStreamNoFinalizer;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.*;
import com.wisdommotor.gbos.mapper.business.telemetry.CanSecondMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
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
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.TreeMap;

@Service
@ConditionalOnProperty(name = "gbos.can-archive.enabled", havingValue = "true")
public class CanSecondArchive {
    private static final Logger log = LoggerFactory.getLogger(CanSecondArchive.class);
    private static final TypeReference<List<Archived>> ROWS = new TypeReference<>() {};
    private final CanSecondMapper mapper;
    private final CanArchiveStorage storage;
    private final ObjectMapper json;
    private final TransactionTemplate transactions;
    private final boolean prune;
    private final long retainSeconds;
    private final boolean automatic;

    public CanSecondArchive(CanSecondMapper mapper, CanArchiveStorage storage,
                            ObjectMapper json, PlatformTransactionManager transactions,
                            @Value("${gbos.can-seconds.prune-enabled:false}") boolean prune,
                            @Value("${gbos.can-seconds.retain-seconds:600}") long retainSeconds,
                            @Value("${gbos.can-seconds.archive-enabled:false}") boolean automatic) {
        if (retainSeconds < 60) throw new IllegalArgumentException("CAN 本地保留时间至少为一分钟");
        this.mapper = mapper;
        this.storage = storage;
        this.json = json;
        this.transactions = new TransactionTemplate(transactions);
        this.prune = prune;
        this.retainSeconds = retainSeconds;
        this.automatic = automatic;
    }

    @Scheduled(scheduler = "canArchiveScheduler", fixedDelayString = "${gbos.can-seconds.archive-delay-ms:1000}")
    public void schedule() {
        if (automatic) runDue(Instant.now());
    }

    public int runDue(Instant now) {
        Instant receivedCutoff = now.minusSeconds(retainSeconds);
        long cutoff = Math.floorDiv(receivedCutoff.getEpochSecond(), 60) * 60;
        int archived = 0;
        for (Bucket bucket : mapper.due(cutoff, receivedCutoff, 16, prune)) {
            try {
                if (archive(bucket, receivedCutoff)) archived++;
            } catch (RuntimeException error) {
                log.warn("CAN 秒数据段归档失败，保留本地。tenant={} dept={} system={} minute={}",
                        bucket.tenant(), bucket.department(), bucket.system(), bucket.minute(), error);
            }
        }
        return archived;
    }

    private boolean archive(Bucket bucket, Instant receivedCutoff) {
        var rows = eligible(bucket, receivedCutoff, false);
        if (rows.isEmpty()) return false;
        var previous = mapper.manifest(bucket, false);
        var contents = new TreeMap<Long, String>();
        if (previous != null) contents.putAll(read(previous));
        rows.forEach(row -> contents.merge(row.key().second(), CanSecondCompression.unpack(row.payload()),
                this::mergePayload));
        Instant updated = rows.stream().map(Stored::updated).max(Instant::compareTo).orElseThrow();
        if (previous != null && previous.sourceUpdated().isAfter(updated)) updated = previous.sourceUpdated();
        var next = writeVerified(bucket, previous, contents, updated);

        return Boolean.TRUE.equals(transactions.execute(status -> {
            // COS 写入完成后才开始此短事务，防止删除导出期间发生变化的秒记录。
            if (!eligible(bucket, receivedCutoff, true).equals(rows)
                    || !Objects.equals(mapper.manifest(bucket, true), previous)) {
                return false;
            }
            mapper.publish(next);
            if (prune && mapper.remove(bucket, receivedCutoff) != rows.size())
                throw new IllegalStateException("归档清理行数不一致");
            return true;
        }));
    }

    private List<Stored> eligible(Bucket bucket, Instant receivedCutoff, boolean lock) {
        return mapper.bucketRows(bucket, lock).stream().filter(row -> !row.updated().isAfter(receivedCutoff)).toList();
    }

    private String mergePayload(String previous, String current) {
        if (previous.equals(current)) return current;
        try {
            var reader = json.readerFor(Sample.class).with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
            Sample old = reader.readValue(previous);
            Sample fresh = reader.readValue(current);
            return json.writeValueAsString(old.merge(fresh));
        } catch (IOException error) {
            throw new IllegalStateException("CAN 秒归档合并失败", error);
        }
    }

    boolean pruningEnabled() {
        return prune;
    }

    Segment writeVerified(Bucket bucket, Segment previous, TreeMap<Long, String> contents, Instant updated) {
        byte[] compressed = compress(contents.entrySet().stream().map(row -> new Archived(row.getKey(), row.getValue())).toList());
        String sha = digest(compressed);
        String key = "prod/telemetry-can/seconds-v1/" + part(bucket.tenant()) + "/" + bucket.department() + "/"
                + part(bucket.vehicle()) + "/" + part(bucket.system()) + "/" + bucket.minute() + "-" + sha + ".json.zst";
        var next = new Segment(bucket, key, sha, mask(bucket, contents),
                updated);
        if (previous == null || !key.equals(previous.objectKey())) storage.put(key, compressed);
        if (!read(next).equals(contents)) throw new IllegalStateException("CAN 归档回读内容不一致");
        return next;
    }

    public TreeMap<Long, String> read(Segment segment) {
        var bytes = storage.get(segment.objectKey());
        if (!digest(bytes).equals(segment.sha256())) throw new IllegalStateException("CAN 秒归档校验失败");
        try (var codec = new ZstdInputStreamNoFinalizer(new ByteArrayInputStream(bytes))) {
            List<Archived> rows = json.readValue(codec, ROWS);
            var contents = new TreeMap<Long, String>();
            for (var row : rows) {
                if (contents.put(row.second(), row.payload()) != null) throw new IllegalStateException("CAN 归档出现重复采集秒");
            }
            if (mask(segment.bucket(), contents) != segment.mask()) throw new IllegalStateException("CAN 归档秒数与目录不符");
            return contents;
        } catch (IOException error) {
            throw new IllegalStateException("CAN 秒归档解压失败", error);
        }
    }

    private long mask(Bucket bucket, TreeMap<Long, String> rows) {
        long mask = 0;
        for (long second : rows.keySet()) {
            long offset = second - bucket.minute();
            if (offset < 0 || offset >= 60) throw new IllegalStateException("CAN 归档包含范围外采集秒");
            mask |= 1L << offset;
        }
        return mask;
    }

    private byte[] compress(List<Archived> rows) {
        var output = new ByteArrayOutputStream();
        try (var codec = new ZstdOutputStreamNoFinalizer(output, 1)) {
            json.writeValue(codec, rows);
        } catch (IOException error) {
            throw new IllegalStateException("CAN 秒归档压缩失败", error);
        }
        return output.toByteArray();
    }

    private String part(String part) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(part.getBytes(StandardCharsets.UTF_8));
    }

    private String digest(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }
}
