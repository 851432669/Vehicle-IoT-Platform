package com.wisdommotor.gbos.service.business.report;

import com.wisdommotor.gbos.service.business.support.FaultCodeCatalog;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** Phase 1 深度专题计算器：VCU 故障汇报（时长分档/集中度/故障簇/未收录码）与组织总体运行月报（<1km断点/上线率/充放电汇总）。 */
final class ReportDeepDiveHelper {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter BJ_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss").withZone(ZONE);
    private static final DateTimeFormatter SHORT_BJ =
            DateTimeFormatter.ofPattern("MM-dd HH:mm").withZone(ZONE);

    private ReportDeepDiveHelper() {}

    record FaultItem(
            String id,
            String vehicleId,
            String plateNo,
            String orgName,
            String energyType,
            int level,
            String rawCode,
            String displayCode,
            String canonicalCode,
            String name,
            String mechanism,
            boolean catalogued,
            Instant startedAt,
            long durationSeconds,
            String status) {}

    static final class DailyVehicleOps {
        double mileageKm;
        double energyKwh;
        boolean energyObserved;
        double chargeKwh;
        int chargeCount;
        double drivingMinutes;
        double idleStandingMinutes;
        double acMinutes;
        boolean online;
    }

    static Map<String, Object> buildFaultReport(
            List<FaultItem> allItems,
            Map<String, Map<String, Object>> vehicles,
            int minLevel,
            int exactLevel,
            int minDurationSec,
            String fromDate,
            String toDate) {
        int effectiveMinDur = Math.max(0, minDurationSec);
        int effectiveMinLevel = Math.max(0, minLevel);

        List<FaultItem> filtered = new ArrayList<>();
        for (FaultItem item : allItems) {
            if (exactLevel > 0 ? item.level() != exactLevel : item.level() < effectiveMinLevel) continue;
            if (effectiveMinDur > 0 && item.durationSeconds() < effectiveMinDur) continue;
            filtered.add(item);
        }

        long totalDurationSec = 0L;
        long maxDurationSec = 0L;
        Set<String> affectedVehicles = new LinkedHashSet<>();
        Map<String, List<FaultItem>> byCode = new LinkedHashMap<>();
        Map<String, List<FaultItem>> byVehicle = new LinkedHashMap<>();
        Map<LocalDate, List<FaultItem>> byDate = new TreeMap<>();
        int[] hourlyCounts = new int[24];

        for (FaultItem item : filtered) {
            totalDurationSec += item.durationSeconds();
            if (item.durationSeconds() > maxDurationSec) maxDurationSec = item.durationSeconds();
            affectedVehicles.add(item.vehicleId());
            String codeKey = item.canonicalCode().isEmpty() ? item.rawCode() : item.canonicalCode();
            if (codeKey.isEmpty()) codeKey = item.name().isEmpty() ? "UNKNOWN" : item.name();
            byCode.computeIfAbsent(codeKey, unused -> new ArrayList<>()).add(item);
            byVehicle.computeIfAbsent(item.vehicleId(), unused -> new ArrayList<>()).add(item);
            LocalDate day = item.startedAt().atZone(ZONE).toLocalDate();
            byDate.computeIfAbsent(day, unused -> new ArrayList<>()).add(item);
            hourlyCounts[item.startedAt().atZone(ZONE).getHour()]++;
        }

        // 4 档故障持续时长分布
        record BucketSpec(String key, String label, long minExcl, long maxIncl) {}
        List<BucketSpec> specs = List.of(
                new BucketSpec("gt30m", "30 分钟以上", 1800L, Long.MAX_VALUE),
                new BucketSpec("10to30m", "10–30 分钟", 600L, 1800L),
                new BucketSpec("2to10m", "2–10 分钟", 120L, 600L),
                new BucketSpec("le2m", "2 分钟以内", -1L, 120L));
        List<Map<String, Object>> durationBuckets = new ArrayList<>();
        for (BucketSpec spec : specs) {
            List<FaultItem> inBucket = filtered.stream()
                    .filter(i -> i.durationSeconds() > spec.minExcl() && i.durationSeconds() <= spec.maxIncl())
                    .toList();
            long bMax = inBucket.stream().mapToLong(FaultItem::durationSeconds).max().orElse(0L);
            Map<String, Long> bCodes = new LinkedHashMap<>();
            Map<String, String> bLabels = new HashMap<>();
            for (FaultItem i : inBucket) {
                String k = i.canonicalCode().isEmpty() ? i.rawCode() : i.canonicalCode();
                bCodes.merge(k, 1L, Long::sum);
                bLabels.putIfAbsent(k, formatFaultBrief(i));
            }
            String topStr = bCodes.entrySet().stream()
                    .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                    .limit(3)
                    .map(e -> bLabels.getOrDefault(e.getKey(), e.getKey()) + " ×" + e.getValue())
                    .reduce((a, b) -> a + "、 " + b)
                    .orElse("—");
            Map<String, Object> b = new LinkedHashMap<>();
            b.put("key", spec.key());
            b.put("label", spec.label());
            b.put("count", inBucket.size());
            b.put("sharePct", filtered.isEmpty() ? 0.0 : round2(100.0 * inBucket.size() / filtered.size()));
            b.put("maxDurationSeconds", bMax);
            b.put("topFaultsSummary", topStr);
            durationBuckets.add(b);
        }

        // 本期故障清单（按条数降序，同条数按累计时长降序）
        List<Map<String, Object>> faultList = new ArrayList<>();
        List<Map<String, Object>> uncataloguedCodes = new ArrayList<>();
        for (var entry : byCode.entrySet()) {
            List<FaultItem> group = entry.getValue();
            FaultItem rep = group.getFirst();
            long sumDur = group.stream().mapToLong(FaultItem::durationSeconds).sum();
            long maxDur = group.stream().mapToLong(FaultItem::durationSeconds).max().orElse(0L);
            int maxLvl = group.stream().mapToInt(FaultItem::level).max().orElse(rep.level());
            Set<String> vSet = new LinkedHashSet<>();
            Set<String> plateSample = new LinkedHashSet<>();
            for (FaultItem g : group) {
                vSet.add(g.vehicleId());
                plateSample.add(g.plateNo());
            }
            boolean catalogued = group.stream().anyMatch(FaultItem::catalogued);
            String resolvedName = group.stream()
                    .map(FaultItem::name)
                    .filter(s -> s != null && !s.isBlank() && !"未知故障".equals(s))
                    .findFirst()
                    .orElse("");
            String displayName = catalogued || !resolvedName.isBlank()
                    ? (resolvedName.isBlank() ? "整车故障" : resolvedName)
                    : "未收录（码 " + (rep.rawCode().isBlank() ? rep.canonicalCode() : rep.rawCode()) + "，定义表无对应条目）";

            Map<String, Object> row = new LinkedHashMap<>();
            row.put("level", maxLvl);
            row.put("faultCode", rep.canonicalCode().isBlank() ? rep.rawCode() : rep.canonicalCode());
            row.put("rawCode", rep.rawCode());
            row.put("displayCode", rep.displayCode());
            row.put("name", displayName);
            row.put("mechanism", rep.mechanism().isBlank() ? "—" : rep.mechanism());
            row.put("catalogued", catalogued);
            row.put("count", group.size());
            row.put("vehicleCount", vSet.size());
            row.put("avgDurationSeconds", Math.round((double) sumDur / group.size()));
            row.put("maxDurationSeconds", maxDur);
            row.put("totalDurationSeconds", sumDur);
            row.put("durationSharePct", totalDurationSec > 0 ? round2(100.0 * sumDur / totalDurationSec) : 0.0);
            faultList.add(row);

            if (!catalogued) {
                Map<String, Object> unc = new LinkedHashMap<>();
                unc.put("rawCode", rep.rawCode());
                unc.put("canonicalCode", rep.canonicalCode());
                unc.put("occurrences", group.size());
                unc.put("vehicleCount", vSet.size());
                unc.put("maxDurationSeconds", maxDur);
                unc.put("sampleVehicles", plateSample.stream().limit(5).toList());
                uncataloguedCodes.add(unc);
            }
        }
        faultList.sort(Comparator
                .comparingInt((Map<String, Object> r) -> -asInt(r.get("count")))
                .thenComparingLong(r -> -asLong(r.get("totalDurationSeconds"))));
        uncataloguedCodes.sort(Comparator.comparingInt((Map<String, Object> r) -> -asInt(r.get("occurrences"))));

        // 车辆故障画像（按故障条数降序）
        List<Map<String, Object>> vehicleProfiles = new ArrayList<>();
        int multiFaultVehicles = 0;
        for (var entry : byVehicle.entrySet()) {
            String vid = entry.getKey();
            List<FaultItem> items = new ArrayList<>(entry.getValue());
            items.sort(Comparator.comparing(FaultItem::startedAt));
            if (items.size() >= 3) multiFaultVehicles++;
            long vMaxDur = items.stream().mapToLong(FaultItem::durationSeconds).max().orElse(0L);
            Map<String, Long> codeCnt = new LinkedHashMap<>();
            Map<String, String> codeLabel = new HashMap<>();
            for (FaultItem i : items) {
                String k = i.canonicalCode().isEmpty() ? i.rawCode() : i.canonicalCode();
                codeCnt.merge(k, 1L, Long::sum);
                codeLabel.putIfAbsent(k, formatFaultBrief(i));
            }
            List<Map.Entry<String, Long>> sortedCodes = codeCnt.entrySet().stream()
                    .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                    .toList();
            StringBuilder topSummary = new StringBuilder();
            for (int idx = 0; idx < Math.min(2, sortedCodes.size()); idx++) {
                if (idx > 0) topSummary.append("；");
                var ce = sortedCodes.get(idx);
                topSummary.append(codeLabel.getOrDefault(ce.getKey(), ce.getKey())).append(" ×").append(ce.getValue());
            }
            int otherKinds = Math.max(0, sortedCodes.size() - 2);
            if (otherKinds > 0) topSummary.append("；另有 ").append(otherKinds).append(" 类");

            FaultItem first = items.getFirst();
            FaultItem last = items.getLast();
            var asset = vehicles.getOrDefault(vid, Map.of());
            String energyType = !first.energyType().isBlank()
                    ? first.energyType()
                    : String.valueOf(asset.getOrDefault("能源类型", "—"));

            Map<String, Object> vp = new LinkedHashMap<>();
            vp.put("vehicleId", vid);
            vp.put("plateNo", first.plateNo());
            vp.put("energyType", simplifyEnergyLabel(energyType));
            vp.put("count", items.size());
            vp.put("teamSharePct", filtered.isEmpty() ? 0.0 : round2(100.0 * items.size() / filtered.size()));
            vp.put("maxDurationSeconds", vMaxDur);
            vp.put("distinctCodes", sortedCodes.size());
            vp.put("topSummary", topSummary.toString());
            vp.put("otherKindsCount", otherKinds);
            vp.put("firstAt", SHORT_BJ.format(first.startedAt()));
            vp.put("lastAt", items.size() > 1 ? SHORT_BJ.format(last.startedAt()) : SHORT_BJ.format(first.startedAt()));
            vehicleProfiles.add(vp);
        }
        vehicleProfiles.sort(Comparator
                .comparingInt((Map<String, Object> r) -> -asInt(r.get("count")))
                .thenComparingLong(r -> -asLong(r.get("maxDurationSeconds"))));

        // 0-23h 分时段分布 & Top3 高峰时段
        List<Map<String, Object>> hourlyDist = new ArrayList<>(24);
        List<Map.Entry<Integer, Integer>> nonZeroHours = new ArrayList<>();
        for (int h = 0; h < 24; h++) {
            hourlyDist.add(Map.of("hour", h, "label", String.format(Locale.ROOT, "%02d时", h), "count", hourlyCounts[h]));
            if (hourlyCounts[h] > 0) nonZeroHours.add(Map.entry(h, hourlyCounts[h]));
        }
        nonZeroHours.sort((a, b) -> Integer.compare(b.getValue(), a.getValue()));
        List<Map<String, Object>> peakHours = nonZeroHours.stream()
                .limit(3)
                .map(e -> Map.<String, Object>of("hour", e.getKey(), "label", e.getKey() + " 时", "count", e.getValue()))
                .toList();

        // 逐日故障量
        List<Map<String, Object>> dailyTrend = new ArrayList<>();
        for (var entry : byDate.entrySet()) {
            List<FaultItem> dayItems = entry.getValue();
            Set<String> dVehicles = new HashSet<>();
            Map<String, Long> dCodes = new LinkedHashMap<>();
            Map<String, String> dLabels = new HashMap<>();
            long dMaxDur = 0L;
            for (FaultItem i : dayItems) {
                dVehicles.add(i.vehicleId());
                if (i.durationSeconds() > dMaxDur) dMaxDur = i.durationSeconds();
                String k = i.canonicalCode().isEmpty() ? i.rawCode() : i.canonicalCode();
                dCodes.merge(k, 1L, Long::sum);
                dLabels.putIfAbsent(k, formatShortLabel(i));
            }
            String mainSummary = dCodes.entrySet().stream()
                    .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                    .limit(3)
                    .map(e -> dLabels.getOrDefault(e.getKey(), e.getKey()) + "×" + e.getValue())
                    .reduce((a, b) -> a + "、")
                    .orElse("—");
            dailyTrend.add(Map.of(
                    "date", entry.getKey().toString(),
                    "count", dayItems.size(),
                    "vehicleCount", dVehicles.size(),
                    "maxDurationSeconds", dMaxDur,
                    "mainFaults", mainSummary));
        }

        // 故障时空聚类（同车 120 秒内连发多码或单次停驶 >= 30 分钟）
        List<Map<String, Object>> clusters = buildClusters(byVehicle);

        // 4 条自动化现象总结（01..04）
        List<Map<String, Object>> notablePhenomena =
                buildPhenomena(filtered, totalDurationSec, durationBuckets, faultList, uncataloguedCodes, vehicleProfiles, clusters);

        // 附表故障明细：按单车故障数量降序、车牌、开始时间升序排序
        Map<String, Integer> vCountOrder = new HashMap<>();
        byVehicle.forEach((k, v) -> vCountOrder.put(k, v.size()));
        List<FaultItem> sortedDetails = new ArrayList<>(filtered);
        sortedDetails.sort(Comparator
                .comparingInt((FaultItem i) -> -vCountOrder.getOrDefault(i.vehicleId(), 0))
                .thenComparing(FaultItem::plateNo)
                .thenComparing(FaultItem::startedAt));

        int totalDetailCount = sortedDetails.size();
        List<Map<String, Object>> detailRows = sortedDetails.stream()
                .limit(500)
                .map(i -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("_id", i.id());
                    m.put("vehicleId", i.vehicleId());
                    m.put("startAt", SHORT_BJ.format(i.startedAt()));
                    m.put("startAtFull", BJ_FMT.format(i.startedAt()));
                    m.put("plateNo", i.plateNo());
                    m.put("level", i.level());
                    m.put("faultCode", i.canonicalCode().isBlank() ? i.rawCode() : i.canonicalCode());
                    m.put("rawCode", i.rawCode());
                    m.put("name", i.name().isBlank() || "未知故障".equals(i.name())
                            ? "未收录（码 " + (i.rawCode().isBlank() ? i.canonicalCode() : i.rawCode()) + "，定义表无对应条目）"
                            : i.name());
                    m.put("mechanism", i.mechanism().isBlank() ? "—" : i.mechanism());
                    m.put("durationSeconds", i.durationSeconds());
                    return m;
                })
                .toList();

        long uncOccurrences = uncataloguedCodes.stream().mapToLong(u -> asLong(u.get("occurrences"))).sum();
        String topDurCode = faultList.isEmpty() ? "" : String.valueOf(faultList.getFirst().get("faultCode"));
        double topDurShare = 0.0;
        if (!faultList.isEmpty()) {
            var maxDurEntry = faultList.stream()
                    .max(Comparator.comparingDouble(r -> ((Number) r.get("durationSharePct")).doubleValue()))
                    .orElse(faultList.getFirst());
            topDurCode = String.valueOf(maxDurEntry.get("faultCode"));
            topDurShare = ((Number) maxDurEntry.get("durationSharePct")).doubleValue();
        }

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalCount", filtered.size());
        summary.put("rawCount", allItems.size());
        summary.put("vehicleCount", affectedVehicles.size());
        summary.put("totalVehiclesInScope", vehicles.size());
        summary.put("multiFaultVehicleCount", multiFaultVehicles);
        summary.put("totalDurationSeconds", totalDurationSec);
        summary.put("avgDurationSeconds", filtered.isEmpty() ? 0L : Math.round((double) totalDurationSec / filtered.size()));
        summary.put("maxDurationSeconds", maxDurationSec);
        summary.put("distinctCodeCount", faultList.size());
        summary.put("uncataloguedCodeCount", uncataloguedCodes.size());
        summary.put("uncataloguedOccurrences", uncOccurrences);
        summary.put("topDurationCode", topDurCode);
        summary.put("topDurationSharePct", topDurShare);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("filters", Map.of("minLevel", effectiveMinLevel, "exactLevel", exactLevel, "minDurationSeconds", effectiveMinDur));
        out.put("from", fromDate);
        out.put("to", toDate);
        out.put("summary", summary);
        out.put("durationBuckets", durationBuckets);
        out.put("faultList", faultList);
        out.put("uncataloguedCodes", uncataloguedCodes);
        out.put("vehicleProfiles", vehicleProfiles);
        out.put("hourlyDistribution", hourlyDist);
        out.put("peakHours", peakHours);
        out.put("dailyTrend", dailyTrend);
        out.put("clusters", clusters);
        out.put("notablePhenomena", notablePhenomena);
        out.put("details", detailRows);
        out.put("detailsTotal", totalDetailCount);
        return out;
    }

    private static List<Map<String, Object>> buildClusters(Map<String, List<FaultItem>> byVehicle) {
        List<Map<String, Object>> clusters = new ArrayList<>();
        for (var entry : byVehicle.entrySet()) {
            List<FaultItem> items = new ArrayList<>(entry.getValue());
            items.sort(Comparator.comparing(FaultItem::startedAt));
            List<List<FaultItem>> groups = new ArrayList<>();
            List<FaultItem> cur = new ArrayList<>();
            for (FaultItem item : items) {
                if (cur.isEmpty()) {
                    cur.add(item);
                } else {
                    Instant prevTime = cur.getLast().startedAt();
                    if (Duration.between(prevTime, item.startedAt()).toSeconds() <= 120) {
                        cur.add(item);
                    } else {
                        groups.add(cur);
                        cur = new ArrayList<>();
                        cur.add(item);
                    }
                }
            }
            if (!cur.isEmpty()) groups.add(cur);

            for (List<FaultItem> g : groups) {
                long maxDur = g.stream().mapToLong(FaultItem::durationSeconds).max().orElse(0L);
                Set<String> distinct = new LinkedHashSet<>();
                List<String> codeSeq = new ArrayList<>();
                for (FaultItem i : g) {
                    String c = i.canonicalCode().isEmpty() ? i.rawCode() : i.canonicalCode();
                    distinct.add(c);
                    codeSeq.add(c + (i.name().isBlank() ? "" : "(" + truncate(i.name(), 12) + ")"));
                }
                if (g.size() < 2 && maxDur < 1800) continue;
                FaultItem head = g.getFirst();
                FaultItem tail = g.getLast();
                Map<String, Object> c = new LinkedHashMap<>();
                c.put("vehicleId", head.vehicleId());
                c.put("plateNo", head.plateNo());
                c.put("startAt", SHORT_BJ.format(head.startedAt()));
                c.put("endAt", SHORT_BJ.format(tail.startedAt()));
                c.put("count", g.size());
                c.put("distinctCodes", distinct.size());
                c.put("maxDurationSeconds", maxDur);
                c.put("primaryCode", head.canonicalCode().isEmpty() ? head.rawCode() : head.canonicalCode());
                c.put("primaryName", head.name().isBlank() ? "未收录故障" : head.name());
                c.put("isMultiSystemCascade", distinct.size() >= 3);
                c.put("codesSummary", String.join(" → ", codeSeq.stream().limit(6).toList())
                        + (codeSeq.size() > 6 ? " …等" + codeSeq.size() + "条" : ""));
                clusters.add(c);
            }
        }
        clusters.sort(Comparator
                .comparing((Map<String, Object> c) -> Boolean.TRUE.equals(c.get("isMultiSystemCascade")) ? 0 : 1)
                .thenComparingInt(c -> -asInt(c.get("count")))
                .thenComparingLong(c -> -asLong(c.get("maxDurationSeconds"))));
        return clusters.stream().limit(25).toList();
    }

    private static List<Map<String, Object>> buildPhenomena(
            List<FaultItem> filtered,
            long totalDurationSec,
            List<Map<String, Object>> durationBuckets,
            List<Map<String, Object>> faultList,
            List<Map<String, Object>> uncataloguedCodes,
            List<Map<String, Object>> vehicleProfiles,
            List<Map<String, Object>> clusters) {
        if (filtered.isEmpty()) return List.of();
        List<Map<String, Object>> list = new ArrayList<>();

        // 01 主导耗时故障
        var topByDur = faultList.stream()
                .max(Comparator.comparingLong(r -> asLong(r.get("totalDurationSeconds"))))
                .orElse(null);
        if (topByDur != null && totalDurationSec > 0) {
            list.add(Map.of(
                    "index", "01",
                    "title", topByDur.get("name") + "占主导",
                    "detail", String.format(Locale.ROOT,
                            "共 %d 条故障涉及 %d 类编码；其中 %s（%s）即 %d 条（%.1f%%）、涉及 %d 台车，累计时长占比 %.1f%%，单次最长 %s。",
                            filtered.size(), faultList.size(), topByDur.get("faultCode"), topByDur.get("name"),
                            asInt(topByDur.get("count")), 100.0 * asInt(topByDur.get("count")) / filtered.size(),
                            asInt(topByDur.get("vehicleCount")),
                            ((Number) topByDur.get("durationSharePct")).doubleValue(),
                            formatDurationZh(asLong(topByDur.get("maxDurationSeconds"))))));
        }

        // 02 长停驶 vs 瞬时恢复
        var gt30 = durationBuckets.get(0);
        var le2 = durationBuckets.get(3);
        list.add(Map.of(
                "index", "02",
                "title", asInt(gt30.get("count")) > 0 ? "长时间停驶与瞬时自恢复并存" : "以短时自恢复故障为主",
                "detail", String.format(Locale.ROOT,
                        "单次超过 30 分钟的共 %d 条（%.1f%%），最长 %s；2 分钟以内的瞬时故障共 %d 条（%.1f%%），以短时自恢复为主。",
                        asInt(gt30.get("count")), ((Number) gt30.get("sharePct")).doubleValue(),
                        formatDurationZh(asLong(gt30.get("maxDurationSeconds"))),
                        asInt(le2.get("count")), ((Number) le2.get("sharePct")).doubleValue())));

        // 03 车辆集中度与级联簇
        if (!vehicleProfiles.isEmpty()) {
            var topV = vehicleProfiles.getFirst();
            long multiCascades = clusters.stream()
                    .filter(c -> Boolean.TRUE.equals(c.get("isMultiSystemCascade")))
                    .count();
            list.add(Map.of(
                    "index", "03",
                    "title", "单车故障集中度" + (((Number) topV.get("teamSharePct")).doubleValue() >= 25.0 ? "高" : "分布"),
                    "detail", String.format(Locale.ROOT,
                            "涉及 %d 台车，单台最多为 %s（%d 条，占 %.1f%%、涉及 %d 类故障码）%s。",
                            vehicleProfiles.size(), topV.get("plateNo"), asInt(topV.get("count")),
                            ((Number) topV.get("teamSharePct")).doubleValue(), asInt(topV.get("distinctCodes")),
                            multiCascades > 0 ? "；检测到 " + multiCascades + " 次同车 2 分钟内多码并发簇" : "")));
        }

        // 04 未收录故障码提示
        if (!uncataloguedCodes.isEmpty()) {
            String codesText = uncataloguedCodes.stream()
                    .map(u -> String.valueOf(u.get("rawCode")).isBlank()
                            ? String.valueOf(u.get("canonicalCode"))
                            : String.valueOf(u.get("rawCode")))
                    .limit(6)
                    .reduce((a, b) -> a + "、")
                    .orElse("");
            long uncTotal = uncataloguedCodes.stream().mapToLong(u -> asLong(u.get("occurrences"))).sum();
            long uncMax = uncataloguedCodes.stream().mapToLong(u -> asLong(u.get("maxDurationSeconds"))).max().orElse(0L);
            list.add(Map.of(
                    "index", "04",
                    "title", "有 " + uncataloguedCodes.size() + " 类故障码待补录定义",
                    "detail", String.format(Locale.ROOT,
                            "%s 在当前标准定义表中暂无条目，本期共 %d 条，单次最长 %s，当前按原始码归档统计。",
                            codesText, uncTotal, formatDurationZh(uncMax))));
        }

        return list;
    }

    static Map<String, Object> buildFleetOpsReport(
            Map<String, Map<String, Object>> vehicles,
            Map<String, Map<LocalDate, DailyVehicleOps>> matrix,
            LocalDate fromDate,
            LocalDate toDate) {
        long totalCalendarDays = Math.max(1L, ChronoUnit.DAYS.between(fromDate, toDate) + 1L);
        Set<String> orgNames = new LinkedHashSet<>();
        List<Map<String, Object>> roster = new ArrayList<>();
        int idx = 1;
        for (var entry : vehicles.entrySet()) {
            var asset = entry.getValue();
            String org = String.valueOf(asset.getOrDefault("组织名称", asset.getOrDefault("所属组织", "—")));
            if (!org.isBlank() && !"—".equals(org)) orgNames.add(org);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("no", idx++);
            row.put("vehicleId", entry.getKey());
            row.put("plateNo", asset.getOrDefault("车牌号", asset.getOrDefault("车辆", entry.getKey())));
            row.put("vehicleModel", asset.getOrDefault("车型", "—"));
            row.put("manufactureDate", asset.getOrDefault("出厂日期", "—"));
            row.put("energyType", asset.getOrDefault("能源类型", "—"));
            row.put("deptName", org);
            row.put("serviceManager", asset.getOrDefault("服务经理", "—"));
            row.put("servicePhone", asset.getOrDefault("服务经理电话", "—"));
            roster.add(row);
        }

        long activeVehicleDays = 0L;
        long energyVehicleDays = 0L;
        double totalMileageKm = 0.0;
        double totalEnergyKwh = 0.0;
        double totalChargeKwh = 0.0;
        long totalChargeCount = 0L;
        double totalDrivingMin = 0.0;
        double totalIdleMin = 0.0;
        double totalAcMin = 0.0;

        List<Map<String, Object>> dailySeries = new ArrayList<>();
        List<Map<String, Object>> lowMileageOutliers = new ArrayList<>();
        List<String> missingDates = new ArrayList<>();

        for (LocalDate d = fromDate; !d.isAfter(toDate); d = d.plusDays(1)) {
            int dayOnlineVehicles = 0;
            int dayEnergyVehicles = 0;
            double dayKm = 0.0;
            double dayEnergy = 0.0;
            double dayCharge = 0.0;
            int dayChargeCnt = 0;
            double dayDriveMin = 0.0;
            double dayIdleMin = 0.0;

            for (String vid : vehicles.keySet()) {
                var dayMap = matrix.get(vid);
                DailyVehicleOps ops = dayMap == null ? null : dayMap.get(d);
                if (ops == null) continue;
                boolean active = ops.online || ops.mileageKm > 0 || ops.energyKwh > 0
                        || ops.drivingMinutes > 0 || ops.idleStandingMinutes > 0 || ops.chargeKwh > 0;
                if (active) dayOnlineVehicles++;
                if (active && ops.energyObserved) dayEnergyVehicles++;
                dayKm += Math.max(0.0, ops.mileageKm);
                dayEnergy += Math.max(0.0, ops.energyKwh);
                dayCharge += Math.max(0.0, ops.chargeKwh);
                dayChargeCnt += Math.max(0, ops.chargeCount);
                dayDriveMin += Math.max(0.0, ops.drivingMinutes);
                dayIdleMin += Math.max(0.0, ops.idleStandingMinutes);
                totalAcMin += Math.max(0.0, ops.acMinutes);
            }

            activeVehicleDays += dayOnlineVehicles;
            energyVehicleDays += dayEnergyVehicles;
            totalMileageKm += dayKm;
            totalEnergyKwh += dayEnergy;
            totalChargeKwh += dayCharge;
            totalChargeCount += dayChargeCnt;
            totalDrivingMin += dayDriveMin;
            totalIdleMin += dayIdleMin;

            if (dayOnlineVehicles == 0) missingDates.add(d.toString());

            Double ec100km = null;
            boolean ec100kmValid = false;
            String omitReason = "";
            if (dayOnlineVehicles == 0) {
                omitReason = "OFFLINE";
            } else if (dayEnergyVehicles < dayOnlineVehicles) {
                omitReason = "INCOMPLETE_ENERGY";
            } else if (dayKm >= 1.0) {
                ec100km = round2(dayEnergy * 100.0 / dayKm);
                ec100kmValid = true;
            } else if (dayKm > 0.0) {
                double rawEc = round2(dayEnergy * 100.0 / dayKm);
                omitReason = "LOW_MILEAGE";
                lowMileageOutliers.add(Map.of(
                        "date", d.toString(),
                        "mileageKm", round2(dayKm),
                        "energyKwh", round2(dayEnergy),
                        "rawEc100km", rawEc));
            } else {
                omitReason = "ZERO_MILEAGE";
            }

            Map<String, Object> dayRow = new LinkedHashMap<>();
            dayRow.put("date", d.toString());
            dayRow.put("activeVehicles", dayOnlineVehicles);
            dayRow.put("energyMeasuredVehicles", dayEnergyVehicles);
            dayRow.put("mileageKm", round2(dayKm));
            dayRow.put("energyKwh", round2(dayEnergy));
            dayRow.put("chargeKwh", round2(dayCharge));
            dayRow.put("chargeCount", dayChargeCnt);
            dayRow.put("ec100km", ec100km);
            dayRow.put("ec100kmValid", ec100kmValid);
            dayRow.put("ec100kmOmitReason", omitReason);
            dayRow.put("drivingMinutes", round2(dayDriveMin));
            dayRow.put("idleMinutes", round2(dayIdleMin));
            dailySeries.add(dayRow);
        }

        int vCount = Math.max(0, vehicles.size());
        long denominatorSlots = (long) vCount * totalCalendarDays;
        double onlineRatePct = denominatorSlots > 0 ? round2(100.0 * activeVehicleDays / denominatorSlots) : 0.0;
        double denomActiveDays = activeVehicleDays > 0 ? (double) activeVehicleDays : (double) Math.max(1L, denominatorSlots);
        double drivingHours = totalDrivingMin / 60.0;
        double idleHours = totalIdleMin / 60.0;
        Double energyPer100Km = totalMileageKm >= 1.0 && energyVehicleDays == activeVehicleDays
                ? round2(totalEnergyKwh * 100.0 / totalMileageKm) : null;
        double avgSpeedKmh = drivingHours > 0 ? round2(totalMileageKm / drivingHours) : 0.0;

        Map<String, Object> kpis = new LinkedHashMap<>();
        kpis.put("vehicleCount", vCount);
        kpis.put("activeVehicleDays", activeVehicleDays);
        kpis.put("energyVehicleDays", energyVehicleDays);
        kpis.put("totalCalendarDays", totalCalendarDays);
        kpis.put("onlineRatePct", onlineRatePct);
        kpis.put("totalMileageKm", round2(totalMileageKm));
        kpis.put("totalEnergyKwh", round2(totalEnergyKwh));
        kpis.put("totalChargeKwh", round2(totalChargeKwh));
        kpis.put("chargeCount", totalChargeCount);
        kpis.put("avgRunningHoursPerVehicleDay", activeVehicleDays > 0 ? round2(drivingHours / denomActiveDays) : 0.0);
        kpis.put("avgDailyMileageKm", activeVehicleDays > 0 ? round2(totalMileageKm / denomActiveDays) : 0.0);
        kpis.put("avgDailyChargeCount", activeVehicleDays > 0 ? round2((double) totalChargeCount / denomActiveDays) : 0.0);
        kpis.put("avgDailyChargeKwh", activeVehicleDays > 0 ? round2(totalChargeKwh / denomActiveDays) : 0.0);
        kpis.put("energyPer100Km", energyPer100Km);
        kpis.put("avgSpeedKmh", avgSpeedKmh);
        kpis.put("drivingSeconds", Math.round(totalDrivingMin * 60.0));
        kpis.put("idleStandingSeconds", Math.round(totalIdleMin * 60.0));
        kpis.put("acMinutes", round2(totalAcMin));
        kpis.put("acNote", "能耗统计含车辆空调能耗，趋势图已对单日行驶里程不足 1 km 的百公里能耗做断点屏蔽。");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("from", fromDate.toString());
        out.put("to", toDate.toString());
        out.put("organizations", List.copyOf(orgNames));
        out.put("roster", roster);
        out.put("kpis", kpis);
        out.put("dailySeries", dailySeries);
        out.put("lowMileageOutliers", lowMileageOutliers);
        out.put("missingTelemetryDates", missingDates);
        return out;
    }

    /** 过滤明显超越物理域或 0xFFFF 上电瞬态值（如 6553.5 V / 5553.5 A / >1200V / >2500A / >250km/h）。 */
    static boolean isPhysicalOutlier(String fieldName, double value) {
        if (!Double.isFinite(value)) return true;
        if (Math.abs(value - 6553.5) < 0.05 || Math.abs(value - 5553.5) < 0.05) return true;
        if (fieldName == null) return false;
        if (fieldName.contains("电压") && !fieldName.contains("单体")) {
            return value < 0 || value > 1200;
        }
        if (fieldName.contains("电流")) {
            return Math.abs(value) > 2500;
        }
        if (fieldName.contains("车速")) {
            return value < 0 || value > 250;
        }
        return false;
    }

    static boolean isSpeedField(String fieldName) {
        return fieldName != null && (fieldName.contains("车速")
                || "S0101010048".equals(fieldName)
                || "S0201010025".equals(fieldName));
    }

    /** 过滤单帧孤立毛刺（如上电首帧 137 km/h 紧接 0 km/h）；真实高速序列连续存在不会触发。 */
    static int filterIsolatedSpikes(List<Map<String, Object>> sortedVehiclePts, String fieldName) {
        if (!isSpeedField(fieldName) || sortedVehiclePts.size() < 2) return 0;
        int removed = 0;
        for (int i = sortedVehiclePts.size() - 1; i >= 0; i--) {
            double v = asDoubleNum(sortedVehiclePts.get(i).get("value"));
            if (v <= 110.0) continue;
            Instant curTs = parsePointInstant(sortedVehiclePts.get(i).get("time"));
            Double prevVal = i > 0 ? asDoubleNum(sortedVehiclePts.get(i - 1).get("value")) : null;
            Double nextVal = i + 1 < sortedVehiclePts.size() ? asDoubleNum(sortedVehiclePts.get(i + 1).get("value")) : null;
            Instant prevTs = i > 0 ? parsePointInstant(sortedVehiclePts.get(i - 1).get("time")) : null;
            Instant nextTs = i + 1 < sortedVehiclePts.size() ? parsePointInstant(sortedVehiclePts.get(i + 1).get("time")) : null;
            boolean prevLowOrGap = prevVal == null || prevVal <= 5.0
                    || (curTs != null && prevTs != null && Duration.between(prevTs, curTs).getSeconds() > 10);
            boolean nextLowOrGap = nextVal == null || nextVal <= 5.0
                    || (curTs != null && nextTs != null && Duration.between(curTs, nextTs).getSeconds() > 10);
            boolean hasImmediateLowNeighbor = (prevVal != null && prevVal <= 5.0) || (nextVal != null && nextVal <= 5.0);
            if (prevLowOrGap && nextLowOrGap && hasImmediateLowNeighbor) {
                sortedVehiclePts.remove(i);
                removed++;
            }
        }
        return removed;
    }

    /** 优先挑选采样充分且有变化的车辆，并用 Min-Max 包络保真降采样（不丢失波峰波谷）。 */
    static List<Map<String, Object>> downsampleEnvelopeSeries(
            List<Map<String, Object>> rawPoints, int maxVehicles, int maxPointsPerVehicle) {
        if (rawPoints == null || rawPoints.isEmpty()) return List.of();
        Map<String, List<Map<String, Object>>> byVehicle = new LinkedHashMap<>();
        for (var pt : rawPoints) {
            String vid = String.valueOf(pt.getOrDefault("vehicleId", ""));
            byVehicle.computeIfAbsent(vid, unused -> new ArrayList<>()).add(pt);
        }
        record RankedVehicle(String vid, List<Map<String, Object>> pts, int multiPoint, int count, double range) {}
        var ranked = new ArrayList<RankedVehicle>(byVehicle.size());
        for (var entry : byVehicle.entrySet()) {
            var pts = entry.getValue();
            double min = Double.POSITIVE_INFINITY, max = Double.NEGATIVE_INFINITY;
            for (var pt : pts) {
                double v = asDoubleNum(pt.get("value"));
                if (v < min) min = v;
                if (v > max) max = v;
            }
            ranked.add(new RankedVehicle(entry.getKey(), pts, pts.size() > 1 ? 1 : 0, pts.size(), max - min));
        }
        ranked.sort(Comparator.comparingInt(RankedVehicle::multiPoint).reversed()
                .thenComparing(RankedVehicle::count, Comparator.reverseOrder())
                .thenComparing(RankedVehicle::range, Comparator.reverseOrder())
                .thenComparing(RankedVehicle::vid));

        List<Map<String, Object>> out = new ArrayList<>();
        int vLimit = Math.min(maxVehicles, ranked.size());
        int targetPerVehicle = Math.max(4, maxPointsPerVehicle);
        for (int vi = 0; vi < vLimit; vi++) {
            var pts = ranked.get(vi).pts();
            if (pts.size() <= targetPerVehicle) {
                out.addAll(pts);
                continue;
            }
            int buckets = Math.max(2, targetPerVehicle / 2);
            double step = (double) pts.size() / buckets;
            int lastAdded = -1;
            for (int b = 0; b < buckets; b++) {
                int start = (int) Math.floor(b * step);
                int end = Math.min(pts.size(), (int) Math.floor((b + 1) * step));
                if (start >= end) continue;
                int minIdx = start, maxIdx = start;
                double minV = asDoubleNum(pts.get(start).get("value"));
                double maxV = minV;
                for (int k = start + 1; k < end; k++) {
                    double val = asDoubleNum(pts.get(k).get("value"));
                    if (val < minV) { minV = val; minIdx = k; }
                    if (val > maxV) { maxV = val; maxIdx = k; }
                }
                if (minIdx == maxIdx) {
                    if (minIdx != lastAdded) { out.add(pts.get(minIdx)); lastAdded = minIdx; }
                } else if (minIdx < maxIdx) {
                    if (minIdx != lastAdded) { out.add(pts.get(minIdx)); lastAdded = minIdx; }
                    if (maxIdx != lastAdded) { out.add(pts.get(maxIdx)); lastAdded = maxIdx; }
                } else {
                    if (maxIdx != lastAdded) { out.add(pts.get(maxIdx)); lastAdded = maxIdx; }
                    if (minIdx != lastAdded) { out.add(pts.get(minIdx)); lastAdded = minIdx; }
                }
            }
            if (lastAdded != pts.size() - 1) out.add(pts.getLast());
        }
        out.sort(Comparator.comparing(pt -> String.valueOf(pt.getOrDefault("time", ""))));
        return out;
    }

    private static double asDoubleNum(Object o) {
        return o instanceof Number n ? n.doubleValue() : 0.0;
    }

    private static Instant parsePointInstant(Object raw) {
        if (raw == null) return null;
        try {
            return Instant.parse(String.valueOf(raw));
        } catch (Exception ignored) {
            return null;
        }
    }

    static String formatDurationZh(long seconds) {
        if (seconds <= 0) return "0 秒";
        if (seconds < 60) return seconds + " 秒";
        long mins = seconds / 60;
        if (mins < 60) return mins + " 分钟";
        long hours = mins / 60;
        long remMin = mins % 60;
        return String.format(Locale.ROOT, "%d 小时 %02d 分", hours, remMin);
    }

    private static String formatFaultBrief(FaultItem i) {
        if (!i.name().isBlank() && !"未知故障".equals(i.name()) && i.catalogued()) {
            return truncate(i.name(), 28);
        }
        String code = i.rawCode().isBlank() ? i.canonicalCode() : i.rawCode();
        return "未收录（码 " + code + "）";
    }

    private static String formatShortLabel(FaultItem i) {
        if (i.catalogued() && !i.name().isBlank()) return truncate(i.name(), 10);
        return (i.canonicalCode().isBlank() ? i.rawCode() : i.canonicalCode()) + " 未收录";
    }

    private static String simplifyEnergyLabel(String raw) {
        if (raw == null || raw.isBlank()) return "—";
        if (raw.contains("纯电") || "1".equals(raw.trim())) return "纯电";
        if (raw.contains("氢")) return "氢燃";
        if (raw.contains("混") || raw.contains("增程")) return "混合";
        return truncate(raw.trim(), 6);
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static double round2(double v) {
        return Double.isFinite(v) ? BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP).doubleValue() : 0.0;
    }

    private static int asInt(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    private static long asLong(Object o) {
        return o instanceof Number n ? n.longValue() : 0L;
    }
}
