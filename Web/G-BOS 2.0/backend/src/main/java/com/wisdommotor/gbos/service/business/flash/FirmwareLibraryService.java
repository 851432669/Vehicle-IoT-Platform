package com.wisdommotor.gbos.service.business.flash;

import com.wisdommotor.gbos.config.business.CanArchiveProperties;
import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary;
import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.Download;
import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.Entry;
import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.Upload;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.mapper.business.flash.FirmwareLibraryMapper;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.async.AsyncRequestBody;
import software.amazon.awssdk.core.async.AsyncResponseTransformer;
import software.amazon.awssdk.services.s3.S3AsyncClient;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CompletionException;

@Service
public class FirmwareLibraryService {
    private final FlashRecordService sessions;
    private final FirmwareLibraryMapper catalog;
    private final ObjectProvider<S3AsyncClient> storage;
    private final ObjectProvider<CanArchiveProperties> configuration;

    public FirmwareLibraryService(FlashRecordService sessions, FirmwareLibraryMapper catalog,
                                  ObjectProvider<S3AsyncClient> storage,
                                  ObjectProvider<CanArchiveProperties> configuration) {
        this.sessions = sessions;
        this.catalog = catalog;
        this.storage = storage;
        this.configuration = configuration;
    }

    public List<Entry> list(boolean management, int page) {
        var actor = actor(management);
        return catalog.list(actor.tenantId(), !management, Math.multiplyExact(page - 1, 50));
    }

    public Entry upload(Upload request) {
        var actor = actor(true);
        String fileName = request.fileName().strip();
        if (!fileName.toLowerCase(Locale.ROOT).matches("[\\p{L}\\p{N}][\\p{L}\\p{N} ._()\\-]{0,115}\\.hex"))
            throw new BusinessFault("FIRMWARE_FILE_INVALID", "请选择文件名有效的 .hex 固件");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(request.content());
            validateHex(bytes);
        } catch (IllegalArgumentException e) {
            throw new BusinessFault("FIRMWARE_FILE_INVALID", ".hex 固件格式或记录校验错误，文件上限为 512 KiB");
        }
        String sha = digest(bytes, "SHA-256");
        String model = request.deviceModel().strip();
        String version = request.version().strip();
        var existing = catalog.version(actor.tenantId(), model, version);
        if (existing.isPresent()) return uploadedVersion(existing.get(), sha);
        try {
            String md5 = Base64.getEncoder().encodeToString(hash(bytes, "MD5"));
            client().putObject(r -> r.bucket(bucket()).key(key(actor.tenantId(), sha))
                            .contentType("application/octet-stream").contentMD5(md5),
                    AsyncRequestBody.fromBytes(bytes)).join();
        } catch (CompletionException e) {
            throw storageUnavailable();
        }
        var entry = new Entry(UUID.randomUUID(), request.name().strip(), model, version,
                fileName, bytes.length, sha, true, Instant.now());
        catalog.insertIfAbsent(actor.tenantId(), actor.userId(), entry);
        return uploadedVersion(catalog.version(actor.tenantId(), model, version).orElseThrow(), sha);
    }

    public void setPublished(UUID id, boolean published) {
        if (!catalog.publish(actor(true).tenantId(), id, published)) throw missing();
    }

    public Download download(UUID id) {
        String tenant = actor(false).tenantId();
        Entry entry = catalog.published(tenant, id).orElseThrow(FirmwareLibraryService::missing);
        byte[] bytes;
        try {
            bytes = client().getObject(r -> r.bucket(bucket()).key(key(tenant, entry.sha256())),
                    AsyncResponseTransformer.toBytes()).join().asByteArray();
        } catch (CompletionException e) {
            throw storageUnavailable();
        }
        if (bytes.length != entry.size() || !entry.sha256().equals(digest(bytes, "SHA-256")))
            throw storageUnavailable();
        return new Download(Base64.getEncoder().encodeToString(bytes));
    }

    private RequestIdentity actor(boolean admin) {
        var session = sessions.session();
        if (admin && !session.administrator())
            throw new BusinessFault("FIRMWARE_ADMIN_REQUIRED", "仅管理员可以管理云端固件");
        return RequestIdentity.current();
    }

    private S3AsyncClient client() {
        S3AsyncClient client = storage.getIfAvailable();
        if (client == null) throw storageUnavailable();
        return client;
    }

    private String bucket() {
        CanArchiveProperties config = configuration.getIfAvailable();
        if (config == null || config.bucket() == null || config.bucket().isBlank()) throw storageUnavailable();
        return config.bucket();
    }

    private static String key(String tenant, String sha) {
        return "prod/telemetry-can/firmware-library/v1/"
                + HexFormat.of().formatHex(tenant.getBytes(StandardCharsets.UTF_8)) + "/" + sha + ".hex";
    }

    private static Entry uploadedVersion(Entry entry, String sha) {
        if (!entry.sha256().equals(sha))
            throw new BusinessFault("FIRMWARE_VERSION_CONFLICT", "此控制器型号下已有同版本固件，请使用新的版本号");
        if (!entry.published())
            throw new BusinessFault("FIRMWARE_VERSION_CONFLICT", "此固件版本已下架，请在列表中重新发布");
        return entry;
    }

    static void validateHex(byte[] bytes) {
        if (bytes.length == 0 || bytes.length > FirmwareLibrary.MAX_BYTES) throw new IllegalArgumentException();
        boolean eof = false;
        boolean data = false;
        for (String line : new String(bytes, StandardCharsets.US_ASCII).split("\\R")) {
            if (line.isBlank()) continue;
            if (eof || line.charAt(0) != ':' || line.length() > 521) throw new IllegalArgumentException();
            byte[] record = HexFormat.of().parseHex(line.substring(1));
            if (record.length < 5 || (record[0] & 255) != record.length - 5) throw new IllegalArgumentException();
            int checksum = 0;
            for (byte value : record) checksum += value & 255;
            if ((checksum & 255) != 0) throw new IllegalArgumentException();
            int type = record[3] & 255;
            int count = record[0] & 255;
            if (type > 5 || type != 0 && (record[1] != 0 || record[2] != 0)
                    || type == 1 && count != 0 || (type == 2 || type == 4) && count != 2
                    || (type == 3 || type == 5) && count != 4) throw new IllegalArgumentException();
            if (type == 1) eof = true;
            if (type == 0 && count > 0) data = true;
        }
        if (!data || !eof) throw new IllegalArgumentException();
    }

    private static byte[] hash(byte[] bytes, String algorithm) {
        try {
            return MessageDigest.getInstance(algorithm).digest(bytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String digest(byte[] bytes, String algorithm) {
        return HexFormat.of().formatHex(hash(bytes, algorithm));
    }

    private static BusinessFault storageUnavailable() {
        return new BusinessFault("FIRMWARE_STORAGE_UNAVAILABLE", "云端固件存储暂不可用");
    }

    private static BusinessFault missing() {
        return new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "云端固件不存在或已下架");
    }
}
