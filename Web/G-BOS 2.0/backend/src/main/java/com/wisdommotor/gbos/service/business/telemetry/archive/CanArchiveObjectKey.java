package com.wisdommotor.gbos.service.business.telemetry.archive;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.regex.Pattern;

final class CanArchiveObjectKey {
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("HHmm").withZone(BEIJING);
    private static final Pattern SIMPLE_ID = Pattern.compile("[A-Za-z0-9_-]{1,36}");
    private static final Pattern NAME_SEPARATOR = Pattern.compile("[^\\p{L}\\p{N}_-]+");
    private static final int MAX_KEY_LENGTH = 250;

    private CanArchiveObjectKey() {}

    static String named(String tenant, long dept, String vehicle, String displayName, Instant minute,
                        String kind, String stream, String checksum) {
        String prefix = "prod/telemetry-can/v2/" + id(tenant) + "/" + dept + "/";
        String suffix = "_" + id(vehicle) + "/" + minute.atZone(BEIJING).toLocalDate() + "/"
                + kind + "/" + id(stream) + "/" + MINUTE.format(minute) + "-" + checksum + ".json.zst";
        String label = displayName == null ? "" : NAME_SEPARATOR.matcher(
                Normalizer.normalize(displayName, Normalizer.Form.NFKC).strip()).replaceAll("-");
        if (label.isBlank() || label.equals("-")) label = "vehicle";
        int limit = MAX_KEY_LENGTH - prefix.length() - suffix.length();
        int end = label.offsetByCodePoints(0, Math.min(limit, label.codePointCount(0, label.length())));
        return prefix + label.substring(0, end) + suffix;
    }

    private static String id(String value) {
        if (SIMPLE_ID.matcher(value).matches()) return value;
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return "~" + HexFormat.of().formatHex(digest, 0, 16);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }
}
