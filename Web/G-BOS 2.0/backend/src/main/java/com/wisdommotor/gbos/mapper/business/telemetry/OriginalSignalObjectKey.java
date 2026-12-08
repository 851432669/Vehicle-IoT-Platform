package com.wisdommotor.gbos.mapper.business.telemetry;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.regex.Pattern;

/** 内容寻址且长度受控的原站分钟级信号 COS 对象键与摘要工具。 */
public final class OriginalSignalObjectKey {
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("HHmm").withZone(BEIJING);
    private static final Pattern SIMPLE_ID = Pattern.compile("[A-Za-z0-9_-]{1,36}");

    private OriginalSignalObjectKey() {}

    public static String key(
            String tenant, long dept, String vehicleId, String systemName, long minuteEpoch, String sha256) {
        Instant minute = Instant.ofEpochSecond(minuteEpoch);
        return "prod/telemetry-can/original-history/v1/" + safeId(tenant) + "/" + dept + "/"
                + safeId(vehicleId) + "/" + minute.atZone(BEIJING).toLocalDate() + "/"
                + safeId(systemName) + "/" + MINUTE.format(minute) + "-" + sha256 + ".ndjson.gz";
    }

    public static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private static String safeId(String value) {
        if (value != null && SIMPLE_ID.matcher(value).matches()) return value;
        byte[] digest;
        try {
            digest = MessageDigest.getInstance("SHA-256")
                    .digest((value == null ? "" : value).getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
        return "~" + HexFormat.of().formatHex(digest, 0, 16);
    }
}
