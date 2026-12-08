package com.wisdommotor.gbos.service.business.support;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.OptionalInt;

/** 统一解析与互转 16 进制（如 0x044E）与 10 进制（如 01102/1102）故障码，并对接整车故障字典释义。 */
public final class FaultCodeCatalog {
    public record Entry(String code, String level, String description, String mechanism) {}

    private static final Map<String, Entry> ENTRIES = load();

    private FaultCodeCatalog() {}

    private static Map<String, Entry> load() {
        String configuredFile = System.getenv("GBOS_FAULT_CODE_CATALOG_FILE");
        try (InputStream stream = configuredFile == null || configuredFile.isBlank()
                ? FaultCodeCatalog.class.getResourceAsStream("/original-fault-codes.json")
                : Files.newInputStream(Path.of(configuredFile))) {
            if (stream == null) return Map.of();
            var mapper = new ObjectMapper();
            Map<String, Entry> raw = mapper.readValue(stream, new TypeReference<>() {});
            return Map.copyOf(raw);
        } catch (IOException error) {
            return Map.of();
        }
    }

    /** 将 0x044E / 16#044E / 0BBB / 01102 / 1102 解析为无符号十进制整数；OBD P/U/B/C 字母前缀码不作数值解析。 */
    public static OptionalInt parseNumber(String raw) {
        if (raw == null) return OptionalInt.empty();
        String text = raw.trim();
        if (text.isEmpty()) return OptionalInt.empty();
        try {
            if (text.regionMatches(true, 0, "0x", 0, 2)) {
                String hex = text.substring(2).trim();
                if (hex.matches("^[0-9a-fA-F]{1,8}$")) {
                    return OptionalInt.of(Integer.parseUnsignedInt(hex, 16));
                }
            } else if (text.regionMatches(true, 0, "16#", 0, 3)) {
                String hex = text.substring(3).trim();
                if (hex.matches("^[0-9a-fA-F]{1,8}$")) {
                    return OptionalInt.of(Integer.parseUnsignedInt(hex, 16));
                }
            } else if (text.matches("^-?\\d+(\\.0+)?$")) {
                long value = Long.parseLong(text.replaceFirst("\\.0+$", ""));
                if (value >= 0 && value <= 0xFFFF_FFFFL) return OptionalInt.of((int) value);
            } else if (text.matches("^[0-9a-fA-F]{1,6}$") && text.matches(".*[a-fA-F].*")) {
                return OptionalInt.of(Integer.parseUnsignedInt(text, 16));
            }
        } catch (NumberFormatException ignored) {
            return OptionalInt.empty();
        }
        return OptionalInt.empty();
    }

    /** 返回用于跨源归并的标准键：数值故障码统一为 5 位零填充十进制（如 01102），其余保留大写原串。 */
    public static String canonicalKey(String raw) {
        if (raw == null) return "";
        String text = raw.trim();
        if (text.isEmpty()) return "";
        var number = parseNumber(text);
        if (number.isPresent() && number.getAsInt() > 0) {
            return String.format(Locale.ROOT, "%05d", number.getAsInt());
        }
        return text.toUpperCase(Locale.ROOT);
    }

    /** 返回十进制故障码文本（若无法解析数值则为空串）。 */
    public static String decimalCode(String raw) {
        var number = parseNumber(raw);
        if (number.isEmpty() || number.getAsInt() <= 0) return "";
        return String.format(Locale.ROOT, "%05d", number.getAsInt());
    }

    /** 返回十六进制规范表达（如 0x044E）；非数值故障码返回空串。 */
    public static String hexCode(String raw) {
        var number = parseNumber(raw);
        if (number.isEmpty() || number.getAsInt() <= 0) return "";
        String hex = Integer.toHexString(number.getAsInt()).toUpperCase(Locale.ROOT);
        if (hex.length() < 4 && hex.length() > 2) hex = "0".repeat(4 - hex.length()) + hex;
        else if (hex.length() == 1) hex = "0" + hex;
        return "0x" + hex;
    }

    /** 返回同时包含原串、10进制（补零/不补零）及16进制（大小写、是否补零）的全部等价值，用于 SQL IN 与过滤匹配。 */
    public static List<String> variants(String raw) {
        if (raw == null) return List.of();
        String text = raw.trim();
        if (text.isEmpty()) return List.of();
        var set = new LinkedHashSet<String>();
        set.add(text);
        set.add(text.toUpperCase(Locale.ROOT));
        set.add(text.toLowerCase(Locale.ROOT));
        var number = parseNumber(text);
        if (number.isPresent() && number.getAsInt() >= 0) {
            int n = number.getAsInt();
            String dec = Integer.toString(n);
            String dec5 = String.format(Locale.ROOT, "%05d", n);
            String rawHex = Integer.toHexString(n);
            String upper4 = String.format(Locale.ROOT, "%04X", n);
            String upper2 = String.format(Locale.ROOT, "%02X", n);
            set.add(dec);
            set.add(dec5);
            for (String h : List.of(rawHex, rawHex.toUpperCase(Locale.ROOT), upper4, upper4.toLowerCase(Locale.ROOT), upper2, upper2.toLowerCase(Locale.ROOT))) {
                set.add("0x" + h);
                set.add("0X" + h);
            }
        }
        return new ArrayList<>(set);
    }

    public static boolean matches(String actual, String criterion) {
        if (criterion == null || criterion.isBlank()) return true;
        if (actual == null || actual.isBlank()) return false;
        String cleanActual = actual.trim();
        String cleanCrit = criterion.trim();
        if (cleanActual.equalsIgnoreCase(cleanCrit)) return true;
        var n1 = parseNumber(cleanActual);
        var n2 = parseNumber(cleanCrit);
        return n1.isPresent() && n2.isPresent() && n1.getAsInt() == n2.getAsInt();
    }

    public static Entry lookup(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String key = canonicalKey(raw);
        Entry entry = ENTRIES.get(key);
        if (entry != null) return entry;
        var num = parseNumber(raw);
        if (num.isPresent()) {
            entry = ENTRIES.get(Integer.toString(num.getAsInt()));
            if (entry != null) return entry;
        }
        return ENTRIES.get(raw.trim());
    }

    public static boolean isCatalogued(String raw) {
        return lookup(raw) != null;
    }

    public static String mechanism(String raw) {
        Entry entry = lookup(raw);
        return entry == null || entry.mechanism() == null ? "" : entry.mechanism().trim();
    }

    public static String resolveDescription(String faultCode, String existingDescription) {
        String existing = existingDescription == null ? "" : existingDescription.trim();
        if (!existing.isEmpty() && !"未知故障".equals(existing) && !"未分类".equals(existing)) {
            return existing;
        }
        Entry entry = lookup(faultCode);
        return entry != null && entry.description() != null && !entry.description().isBlank()
                ? entry.description()
                : existing;
    }

    public static int levelNumber(Entry entry, int fallback) {
        if (entry == null || entry.level() == null) return fallback;
        String s = entry.level();
        if (s.contains("3") || s.contains("三")) return 3;
        if (s.contains("2") || s.contains("二")) return 2;
        if (s.contains("1") || s.contains("一")) return 1;
        return fallback;
    }
}
