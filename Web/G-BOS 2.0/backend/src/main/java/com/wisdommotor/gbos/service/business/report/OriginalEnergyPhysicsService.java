package com.wisdommotor.gbos.service.business.report;

import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

/** Phase 2 物理引擎：基于 1 Hz VCU 明细流执行上电瞬态清洗、双口径丢帧补偿、能量回收积分、行程切分、充电容量反推与平台日表对账。 */
final class OriginalEnergyPhysicsService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter TIME_HM = DateTimeFormatter.ofPattern("HH:mm").withZone(ZONE);
    private static final DateTimeFormatter SHORT_DT = DateTimeFormatter.ofPattern("MM-dd HH:mm").withZone(ZONE);

    private OriginalEnergyPhysicsService() {}

    private static final class DayAcc {
        final LocalDate date;
        long totalRows, validRawAll3Rows, filledValidRows, offEquipmentRows;
        long longEmptySegments, shortDropSegments;
        long startupVoltageTransients, startupCurrentTransients, missingVoltageInMotionRows;
        long speedFilledDrivingRows;
        long curEmptyStreak;

        // 5-way mutually exclusive durations (seconds)
        double drivingRawSec, chargingSec, parkedDeviceOnSec, onlyMainPowerOffSec, otherSec;
        double drivingMinutesFromRaw() { return drivingRawSec / 60.0; }

        // Energies (kWh)
        double netEnergyMainKwh, regenMainKwh, drivingDischargeMainKwh, parkedDischargeMainKwh, chargeMainKwh;
        double netEnergyStrictKwh, regenStrictKwh, chargeStrictKwh;

        double regenSec, chargeSec;
        int stopStarts;
        double weightedSpeedSum, rawSpeedWeightSec, maxSpeed;
        Double startSoc, endSoc;
        double peakRegenPowerKw, peakRegenCurrentA;

        // Speed buckets (0-10, 10-20, 20-30, 30-40, 40-50, 50-60, 60+)
        final double[] speedBucketKwh = new double[7];
        final double[] speedBucketSec = new double[7];
        final double[] drivingSpeedSec = new double[41]; // 5 km/h bins, final bucket includes 200 km/h
        final double[] regenSpeedSec = new double[41];
        // Pedal modes: 0=brake, 1=throttle, 2=coast
        final double[] pedalKwh = new double[3];
        final double[] pedalSec = new double[3];
        // 24h heatmap
        final boolean[] hourHasData = new boolean[24];
        final double[] hourRegenKwh = new double[24];
        final double[] hourNetKwh = new double[24];

        // Overview chart buckets (per 3-minute slot across day)
        final Map<Integer, OverviewBucket> overviewBuckets = new TreeMap<>();

        DayAcc(LocalDate date) { this.date = date; }
    }

    private static final class OverviewBucket {
        double maxSpeed;
        Double soc;
        boolean hasCharge;
        boolean onlyMainOff;
    }

    private static final class TripAcc {
        final LocalDate date;
        int daySeq;
        long startSec, endSec;
        double distanceKm, durationSec, regenKwh, netEnergyKwh;
        int stopStarts;
        boolean stoppedState;
        TripAcc(LocalDate d, long startSec) { this.date = d; this.startSec = startSec; this.endSec = startSec; }
    }

    private static final class ChargeWinAcc {
        final LocalDate date;
        long startSec, endSec;
        double chargeKwh, voltageSum, peakPowerKw;
        long count;
        Double startSoc, endSoc;
        ChargeWinAcc(LocalDate d, long startSec) { this.date = d; this.startSec = startSec; this.endSec = startSec; }
    }

    private static final class ScatterPoint {
        final double speed;
        final double powerKw;
        final String mode;
        ScatterPoint(double speed, double powerKw, String mode) {
            this.speed = speed; this.powerKw = powerKw; this.mode = mode;
        }
    }

    private static final class StreamState {
        Map<String, Object> prevRow;
        long prevSec = -1;
        Double lastRawSpeed, lastRawVolt, lastRawCurr, lastRawSoc, lastRawBrake, lastRawAccel;
        long lastSpeedSec = -99, lastVoltSec = -99, lastCurrSec = -99;
        TripAcc activeTrip;
        ChargeWinAcc activeCharge;
        boolean inMotionForStopStart;
        long lastPeakSec = -1;
        double peakPowerKw;
        double peakCurrentA;
        double peakSpeed;
        int totalRegenSamples;
    }

    static Map<String, Object> analyze(
            RequestIdentity who,
            OriginalHistoryService original,
            List<String> candidateVehicleIds,
            Map<String, Map<String, Object>> vehicles,
            List<OriginalHistoryService.KindDaily> dailyFacts,
            QueryWindow window,
            List<LocalDate> selectedDates,
            Double electricityPrice,
            Double ratedBatteryKwh) {
        if (original == null || candidateVehicleIds.isEmpty()) {
            return unavailable("当前未启用原历史 1 Hz 明细归档或授权车辆为空。");
        }

        // 选择第一个有 VCU 1 Hz 分钟块的车辆，若多辆则优先展示最多数据的主车并列可分析车辆列表
        var windows = selectedDates.isEmpty() ? List.of(window) : selectedDates.stream()
                .map(day -> new QueryWindow(day.atStartOfDay(ZONE).toInstant(), day.plusDays(1).atStartOfDay(ZONE).toInstant()))
                .toList();
        Map<String, Long> vehicleCounts = new TreeMap<>();
        for (var part : windows) {
            original.operationCounts(who, "vehicleControlUnit", candidateVehicleIds, part).byVehicle()
                    .forEach((id, count) -> vehicleCounts.merge(id, count, Long::sum));
        }
        if (vehicleCounts.isEmpty()) {
            return unavailable("当前时间窗口内暂无「整车控制器(VCU)」1 Hz 逐秒明细数据（仅含日报表或未同步子系统）。");
        }

        String focusVid = vehicleCounts.entrySet().stream()
                .max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey)
                .orElse(candidateVehicleIds.getFirst());
        var asset = vehicles.getOrDefault(focusVid, Map.of());
        String plateNo = String.valueOf(asset.getOrDefault("车牌号", asset.getOrDefault("车辆", focusVid)));
        String vehicleModel = String.valueOf(asset.getOrDefault("车型", "—"));

        // 读取平台日统计对照基准
        Map<LocalDate, Map<String, Object>> platformEnergyByDate = new TreeMap<>();
        Map<LocalDate, Double> platformChargeKwhByDate = new TreeMap<>();
        Map<LocalDate, Double> platformChargeMinByDate = new TreeMap<>();
        for (var fact : dailyFacts) {
            if (!focusVid.equals(fact.vehicleId())) continue;
            if ("energy".equals(fact.kind())) {
                platformEnergyByDate.put(fact.date(), fact.values());
            } else if ("charge".equals(fact.kind())) {
                Double amount = nullableNum(fact.values().get("chargeCapacity"));
                if (amount != null) platformChargeKwhByDate.merge(fact.date(), amount, Double::sum);
                Object duration = fact.values().get("chargeTime");
                if (duration != null && !duration.toString().isBlank()) {
                    platformChargeMinByDate.merge(fact.date(), parseDurationMinutes(duration), Double::sum);
                }
            }
        }

        Map<LocalDate, DayAcc> days = new TreeMap<>();
        List<TripAcc> allTrips = new ArrayList<>();
        List<ChargeWinAcc> allChargeWins = new ArrayList<>();
        final double[] scatterSum = new double[41];
        final long[] scatterCnt = new long[41];
        List<ScatterPoint> rawScatter = new ArrayList<>();

        // Stateful stream cursors across chunks
        StreamState st = new StreamState();

        java.util.function.Consumer<List<Map<String, Object>>> consume = chunk -> {
            for (var row : chunk) {
                long sec = ((Number) row.get("_epochSec")).longValue();
                if (st.prevRow != null) {
                    processSample(st.prevRow, st.prevSec, sec, st, days, allTrips, allChargeWins, scatterSum, scatterCnt, rawScatter);
                }
                st.prevRow = row;
                st.prevSec = sec;
            }
        };
        int streamed = 0;
        for (var part : windows) {
            streamed += original.streamFullSeconds(who, "vehicleControlUnit", focusVid, part, consume);
            if (st.prevRow == null) continue;
            processSample(st.prevRow, st.prevSec, st.prevSec + 1, st, days, allTrips, allChargeWins, scatterSum, scatterCnt, rawScatter);
            st.prevRow = null;
            if (st.activeTrip != null) allTrips.add(st.activeTrip);
            if (st.activeCharge != null) allChargeWins.add(st.activeCharge);
            st.activeTrip = null;
            st.activeCharge = null;
            st.inMotionForStopStart = false;
            st.lastSpeedSec = st.lastVoltSec = st.lastCurrSec = -99;
            st.lastRawSoc = st.lastRawBrake = st.lastRawAccel = null;
        }
        days.values().forEach(d -> {
            if (d.curEmptyStreak >= 19) d.longEmptySegments++;
            else if (d.curEmptyStreak > 0) d.shortDropSegments++;
        });

        if (streamed == 0 || days.isEmpty()) {
            return unavailable("已检测到索引记录，但区间内无有效解码行。");
        }
        if (days.values().stream().noneMatch(day -> day.filledValidRows > 0)) {
            return unavailable("区间内没有同时具备有效车速、电压和电流的样本，无法计算能量回收。");
        }

        // Compute summary totals + table/chart DTOs
        double totMiles = 0, totDriveRawMin = 0, totNet = 0, totRegen = 0, totDriveDis = 0, totParkDis = 0, totCharge = 0;
        double totStrictNet = 0, totStrictRegen = 0, totStrictCharge = 0;
        double totRegenSec = 0, totMaxSpd = 0, totSpdWeight = 0, totSpdSec = 0;
        int totStopStarts = 0;
        double[] totSpeedBucketKwh = new double[7], totSpeedBucketSec = new double[7];
        double[] totPedalKwh = new double[3], totPedalSec = new double[3];

        List<Map<String, Object>> dailyTable = new ArrayList<>();
        List<Map<String, Object>> timeComposition = new ArrayList<>();
        List<Map<String, Object>> reconciliation = new ArrayList<>();
        List<Map<String, Object>> qualityStats = new ArrayList<>();
        List<Map<String, Object>> overviewDays = new ArrayList<>();
        List<Map<String, Object>> speedTimeDays = new ArrayList<>();

        for (var entry : days.entrySet()) {
            LocalDate d = entry.getKey();
            DayAcc acc = entry.getValue();
            var pe = platformEnergyByDate.getOrDefault(d, Map.of());
            Double platMiles = nullableNum(pe.get("mileage"));
            double estMiles = round2(acc.weightedSpeedSum / 3600.0);
            double dayMiles = platMiles != null && platMiles >= 0 ? round2(platMiles) : estMiles;
            Double platEnergy = nullableNum(pe.get("consumptionUit"));
            Double platDriveMin = nullableNum(pe.get("runTime"));
            Double platStartSoc = nullableNum(pe.get("firstSoc"));
            Double platEndSoc = nullableNum(pe.get("lastSoc"));
            Double platCharge = platformChargeKwhByDate.getOrDefault(d, nullableNum(pe.get("chargeCapacity")));
            Double platChargeMin = platformChargeMinByDate.getOrDefault(d, nullableNum(pe.get("chargeTime")));

            totMiles += dayMiles;
            totDriveRawMin += acc.drivingMinutesFromRaw();
            totNet += acc.netEnergyMainKwh;
            totRegen += acc.regenMainKwh;
            totDriveDis += acc.drivingDischargeMainKwh;
            totParkDis += acc.parkedDischargeMainKwh;
            totCharge += acc.chargeMainKwh;
            totStrictNet += acc.netEnergyStrictKwh;
            totStrictRegen += acc.regenStrictKwh;
            totStrictCharge += acc.chargeStrictKwh;
            totRegenSec += acc.regenSec;
            totMaxSpd = Math.max(totMaxSpd, acc.maxSpeed);
            totSpdWeight += acc.weightedSpeedSum;
            totSpdSec += acc.rawSpeedWeightSec;
            totStopStarts += acc.stopStarts;
            for (int b = 0; b < 7; b++) { totSpeedBucketKwh[b] += acc.speedBucketKwh[b]; totSpeedBucketSec[b] += acc.speedBucketSec[b]; }
            for (int p = 0; p < 3; p++) { totPedalKwh[p] += acc.pedalKwh[p]; totPedalSec[p] += acc.pedalSec[p]; }

            double denom = acc.netEnergyMainKwh + acc.regenMainKwh;
            double contribPct = denom > 0 ? round2(100.0 * acc.regenMainKwh / denom) : 0.0;
            double ecWith = dayMiles > 0.5 ? round2(acc.netEnergyMainKwh * 100.0 / dayMiles) : 0.0;
            double ecWithout = dayMiles > 0.5 ? round2(denom * 100.0 / dayMiles) : 0.0;
            double equivKm = ecWith > 0 ? round2(acc.regenMainKwh * 100.0 / ecWith) : 0.0;
            double avgRegenKw = acc.regenSec > 0 ? round2(acc.regenMainKwh * 3600.0 / acc.regenSec) : 0.0;
            double weightedAvgSpd = acc.rawSpeedWeightSec > 0 ? round2(acc.weightedSpeedSum / acc.rawSpeedWeightSec) : 0.0;

            Map<String, Object> dayRow = new LinkedHashMap<>();
            dayRow.put("date", d.toString());
            dayRow.put("mileageKm", dayMiles);
            dayRow.put("drivingRawMin", round2(acc.drivingMinutesFromRaw()));
            dayRow.put("platformDrivingMin", platDriveMin == null ? null : round2(platDriveMin));
            dayRow.put("stopStarts", acc.stopStarts);
            dayRow.put("avgSpeedKmh", weightedAvgSpd);
            dayRow.put("maxSpeedKmh", round2(acc.maxSpeed));
            dayRow.put("netEnergyKwh", round4(acc.netEnergyMainKwh));
            dayRow.put("regenKwh", round4(acc.regenMainKwh));
            dayRow.put("dischargeKwh", round4(acc.drivingDischargeMainKwh + acc.parkedDischargeMainKwh));
            dayRow.put("drivingDischargeKwh", round4(acc.drivingDischargeMainKwh));
            dayRow.put("parkedDischargeKwh", round4(acc.parkedDischargeMainKwh));
            dayRow.put("chargeKwh", round4(acc.chargeMainKwh));
            dayRow.put("startSoc", acc.startSoc);
            dayRow.put("endSoc", acc.endSoc);
            dayRow.put("regenMin", round2(acc.regenSec / 60.0));
            dayRow.put("avgRegenPowerKw", avgRegenKw);
            dayRow.put("peakRegenPowerKw", round2(acc.peakRegenPowerKw));
            dayRow.put("peakRegenCurrentA", round1(acc.peakRegenCurrentA));
            dayRow.put("regenContributionPct", contribPct);
            dayRow.put("ecWithRegen", ecWith);
            dayRow.put("ecWithoutRegen", ecWithout);
            dayRow.put("ecReductionKwh", round2(ecWithout - ecWith));
            dayRow.put("equivalentRangeKm", equivKm);
            dayRow.put("savedCostYuan", electricityPrice != null ? round2(acc.regenMainKwh * electricityPrice) : null);
            dayRow.put("strictRegenKwh", round4(acc.regenStrictKwh));
            dayRow.put("strictNetEnergyKwh", round4(acc.netEnergyStrictKwh));
            dayRow.put("strictChargeKwh", round4(acc.chargeStrictKwh));
            dayRow.put("speedBucketKwh", Arrays.stream(acc.speedBucketKwh).map(OriginalEnergyPhysicsService::round4).toArray());
            dayRow.put("pedalKwh", Arrays.stream(acc.pedalKwh).map(OriginalEnergyPhysicsService::round4).toArray());
            dayRow.put("hours", buildHourCells(acc));
            dailyTable.add(dayRow);

            timeComposition.add(Map.of(
                    "date", d.toString(),
                    "drivingMin", round2(acc.drivingRawSec / 60.0),
                    "chargingMin", round2(acc.chargingSec / 60.0),
                    "parkedActiveMin", round2(acc.parkedDeviceOnSec / 60.0),
                    "onlyMainPowerOffMin", round2(acc.onlyMainPowerOffSec / 60.0),
                    "otherMin", round2(acc.otherSec / 60.0)));

            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("date", d.toString());
            rec.put("detailMileageKm", estMiles);
            rec.put("platformMileageKm", platMiles == null ? null : round2(platMiles));
            rec.put("startSoc", acc.startSoc != null ? acc.startSoc : platStartSoc);
            rec.put("endSoc", acc.endSoc != null ? acc.endSoc : platEndSoc);
            rec.put("detailNetEnergyKwh", round4(acc.netEnergyMainKwh));
            rec.put("platformEnergyKwh", platEnergy == null ? null : round2(platEnergy));
            rec.put("energyDeltaKwh", platEnergy == null ? null : round3(acc.netEnergyMainKwh - platEnergy));
            rec.put("detailChargeKwh", round4(acc.chargeMainKwh));
            rec.put("platformChargeKwh", platCharge == null ? null : round2(platCharge));
            rec.put("detailChargeMin", round2(acc.chargeSec / 60.0));
            rec.put("platformChargeMin", platChargeMin == null ? null : round2(platChargeMin));
            rec.put("detailDrivingMin", round2(acc.drivingMinutesFromRaw()));
            rec.put("platformDrivingMin", platDriveMin == null ? null : round2(platDriveMin));
            reconciliation.add(rec);

            Map<String, Object> qs = new LinkedHashMap<>();
            qs.put("date", d.toString());
            qs.put("totalRows", acc.totalRows);
            qs.put("validRawRows", acc.validRawAll3Rows);
            qs.put("filledValidRows", acc.filledValidRows);
            qs.put("offEquipmentRows", acc.offEquipmentRows);
            qs.put("startupTransientsV", acc.startupVoltageTransients);
            qs.put("startupTransientsI", acc.startupCurrentTransients);
            qs.put("longEmptySegments", acc.longEmptySegments);
            qs.put("shortDropSegments", acc.shortDropSegments);
            qs.put("missingVoltInMotionRows", acc.missingVoltageInMotionRows);
            qs.put("speedFilledDrivingRows", acc.speedFilledDrivingRows);
            qualityStats.add(qs);

            List<Map<String, Object>> ovPts = acc.overviewBuckets.entrySet().stream()
                    .map(b -> {
                        int slot = b.getKey();
                        int hh = (slot * 3) / 60;
                        int mm = (slot * 3) % 60;
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("time", String.format(Locale.ROOT, "%02d:%02d", hh, mm));
                        m.put("speed", round1(b.getValue().maxSpeed));
                        m.put("soc", b.getValue().soc);
                        m.put("charging", b.getValue().hasCharge);
                        m.put("offEquipment", b.getValue().onlyMainOff);
                        return m;
                    })
                    .toList();
            Map<String, Object> ovDay = new LinkedHashMap<>();
            ovDay.put("date", d.toString());
            ovDay.put("mileageKm", dayMiles);
            ovDay.put("regenKwh", round4(acc.regenMainKwh));
            ovDay.put("contributionPct", contribPct);
            ovDay.put("startSoc", acc.startSoc);
            ovDay.put("endSoc", acc.endSoc);
            ovDay.put("points", ovPts);
            overviewDays.add(ovDay);
            speedTimeDays.add(Map.of("date", d.toString(),
                    "drivingSeconds", acc.drivingSpeedSec, "regenSeconds", acc.regenSpeedSec));
        }

        // Finalize charging windows & weighted capacity estimation
        List<Map<String, Object>> chargeWindows = new ArrayList<>();
        double capWeightNum = 0, capWeightDen = 0;
        double minEst = Double.POSITIVE_INFINITY, maxEst = Double.NEGATIVE_INFINITY;
        for (ChargeWinAcc w : allChargeWins) {
            if (w.chargeKwh < 1.0 || w.startSoc == null || w.endSoc == null) continue;
            double dSoc = round1(w.endSoc - w.startSoc);
            if (dSoc < 3.0) continue;
            double estCap = round2(w.chargeKwh / (dSoc / 100.0));
            capWeightNum += w.chargeKwh;
            capWeightDen += (dSoc / 100.0);
            minEst = Math.min(minEst, estCap);
            maxEst = Math.max(maxEst, estCap);
            Map<String, Object> cw = new LinkedHashMap<>();
            cw.put("date", w.date.toString());
            cw.put("startTime", TIME_HM.format(Instant.ofEpochSecond(w.startSec)));
            cw.put("endTime", TIME_HM.format(Instant.ofEpochSecond(w.endSec)));
            cw.put("durationMin", round2((w.endSec - w.startSec) / 60.0));
            cw.put("chargeKwh", round4(w.chargeKwh));
            cw.put("startSoc", w.startSoc);
            cw.put("endSoc", w.endSoc);
            cw.put("deltaSoc", dSoc);
            cw.put("estimatedCapacityKwh", estCap);
            cw.put("avgVoltageV", w.count > 0 ? round1(w.voltageSum / w.count) : 0.0);
            cw.put("peakPowerKw", round1(w.peakPowerKw));
            chargeWindows.add(cw);
        }
        Double estimatedCapacityKwh = capWeightDen > 0 ? round1(capWeightNum / capWeightDen) : null;

        // Filter valid trips (>= 0.1km and >= 60s)
        Map<LocalDate, Integer> tripSeq = new HashMap<>();
        List<Map<String, Object>> validTrips = new ArrayList<>();
        int microTripCount = 0;
        for (TripAcc t : allTrips) {
            if (t.distanceKm < 0.1 || t.durationSec < 60) {
                microTripCount++;
                continue;
            }
            int seq = tripSeq.merge(t.date, 1, Integer::sum);
            double avgSpd = t.durationSec > 0 ? round2(t.distanceKm * 3600.0 / t.durationSec) : 0.0;
            double denom = t.netEnergyKwh + t.regenKwh;
            double contrib = denom > 0 ? round2(100.0 * t.regenKwh / denom) : 0.0;
            double ec100 = t.distanceKm > 0.2 ? round2(t.netEnergyKwh * 100.0 / t.distanceKm) : 0.0;
            double eqKm = ec100 > 0 ? round2(t.regenKwh * 100.0 / ec100) : 0.0;
            double stopPerKm = t.stopStarts / Math.max(0.5, t.distanceKm);
            String regime = avgSpd >= 50 || t.distanceKm >= 35 ? "快速/长途为主" : stopPerKm >= 1.2 || avgSpd < 35 ? "城市拥堵" : "城郊/混合";
            Map<String, Object> tr = new LinkedHashMap<>();
            tr.put("label", t.date.toString().substring(5) + " · #" + seq);
            tr.put("date", t.date.toString());
            tr.put("window", TIME_HM.format(Instant.ofEpochSecond(t.startSec)) + "–" + TIME_HM.format(Instant.ofEpochSecond(t.endSec)));
            tr.put("mileageKm", round1(t.distanceKm));
            tr.put("durationMin", round1(t.durationSec / 60.0));
            tr.put("avgSpeedKmh", avgSpd);
            tr.put("regenKwh", round4(t.regenKwh));
            tr.put("netEnergyKwh", round4(t.netEnergyKwh));
            tr.put("contributionPct", contrib);
            tr.put("equivalentRangeKm", eqKm);
            tr.put("regime", regime);
            validTrips.add(tr);
        }

        // Totals
        double totalDenom = totNet + totRegen;
        double totContribPct = totalDenom > 0 ? round2(100.0 * totRegen / totalDenom) : 0.0;
        double totEcWith = totMiles > 0.5 ? round2(totNet * 100.0 / totMiles) : 0.0;
        double totEcWithout = totMiles > 0.5 ? round2(totalDenom * 100.0 / totMiles) : 0.0;
        double totEquivKm = totEcWith > 0 ? round2(totRegen * 100.0 / totEcWith) : 0.0;

        String[] bucketLabels = {"0–10", "10–20", "20–30", "30–40", "40–50", "50–60", "60 以上"};
        List<Map<String, Object>> speedBuckets = new ArrayList<>();
        for (int b = 0; b < 7; b++) {
            double kwh = totSpeedBucketKwh[b];
            double sec = totSpeedBucketSec[b];
            speedBuckets.add(Map.of(
                    "label", bucketLabels[b],
                    "regenKwh", round4(kwh),
                    "sharePct", totRegen > 0 ? round2(100.0 * kwh / totRegen) : 0.0,
                    "avgPowerKw", sec > 0 ? round2(kwh * 3600.0 / sec) : 0.0));
        }

        String[] pedalLabels = {"制动回收", "带油门回收", "滑行回收"};
        List<Map<String, Object>> pedalModes = new ArrayList<>();
        for (int p = 0; p < 3; p++) {
            double kwh = totPedalKwh[p];
            double sec = totPedalSec[p];
            pedalModes.add(Map.of(
                    "label", pedalLabels[p],
                    "regenKwh", round4(kwh),
                    "sharePct", totRegen > 0 ? round2(100.0 * kwh / totRegen) : 0.0,
                    "avgPowerKw", sec > 0 ? round2(kwh * 3600.0 / sec) : 0.0));
        }

        List<Map<String, Object>> scatterCurve = new ArrayList<>();
        for (int b = 0; b < scatterSum.length; b++) {
            if (scatterCnt[b] > 0) {
                scatterCurve.add(Map.of(
                        "speedMid", b * 5 + 2.5,
                        "avgPowerKw", round2(scatterSum[b] / scatterCnt[b]),
                        "count", scatterCnt[b]));
            }
        }
        int stride = Math.max(1, rawScatter.size() / 320);
        List<Map<String, Object>> scatterDots = new ArrayList<>();
        for (int i = 0; i < rawScatter.size(); i += stride) {
            var sp = rawScatter.get(i);
            scatterDots.add(Map.of("speed", round1(sp.speed), "powerKw", round2(sp.powerKw), "mode", sp.mode));
        }

        Map<String, Object> totalSummary = new LinkedHashMap<>();
        totalSummary.put("vehicleId", focusVid);
        totalSummary.put("plateNo", plateNo);
        totalSummary.put("vehicleModel", vehicleModel);
        totalSummary.put("streamedRows", streamed);
        totalSummary.put("dayCount", days.size());
        totalSummary.put("mileageKm", round2(totMiles));
        totalSummary.put("drivingRawMin", round2(totDriveRawMin));
        totalSummary.put("stopStarts", totStopStarts);
        totalSummary.put("avgSpeedKmh", totSpdSec > 0 ? round2(totSpdWeight / totSpdSec) : 0.0);
        totalSummary.put("maxSpeedKmh", round2(totMaxSpd));
        totalSummary.put("netEnergyKwh", round4(totNet));
        totalSummary.put("regenKwh", round4(totRegen));
        totalSummary.put("dischargeKwh", round4(totDriveDis + totParkDis));
        totalSummary.put("drivingDischargeKwh", round4(totDriveDis));
        totalSummary.put("parkedDischargeKwh", round4(totParkDis));
        totalSummary.put("chargeKwh", round4(totCharge));
        totalSummary.put("regenMin", round2(totRegenSec / 60.0));
        totalSummary.put("avgRegenPowerKw", totRegenSec > 0 ? round2(totRegen * 3600.0 / totRegenSec) : 0.0);
        totalSummary.put("peakRegenPowerKw", round2(st.peakPowerKw));
        totalSummary.put("peakRegenCurrentA", round1(st.peakCurrentA));
        totalSummary.put("peakRegenAt", st.lastPeakSec > 0 ? SHORT_DT.format(Instant.ofEpochSecond(st.lastPeakSec)) : "—");
        totalSummary.put("peakRegenSpeedKmh", round1(st.peakSpeed));
        totalSummary.put("regenContributionPct", totContribPct);
        totalSummary.put("ecWithRegen", totEcWith);
        totalSummary.put("ecWithoutRegen", totEcWithout);
        totalSummary.put("ecReductionKwh", round2(totEcWithout - totEcWith));
        totalSummary.put("equivalentRangeKm", totEquivKm);
        totalSummary.put("savedCostYuan", electricityPrice != null ? round2(totRegen * electricityPrice) : null);
        totalSummary.put("electricityPrice", electricityPrice);
        totalSummary.put("ratedBatteryKwh", ratedBatteryKwh);
        totalSummary.put("estimatedCapacityKwh", estimatedCapacityKwh);
        totalSummary.put("capacityRangeText", estimatedCapacityKwh != null && minEst < maxEst
                ? String.format(Locale.ROOT, "%.1f–%.1f kWh", minEst, maxEst) : "—");
        totalSummary.put("strictNetEnergyKwh", round4(totStrictNet));
        totalSummary.put("strictRegenKwh", round4(totStrictRegen));
        totalSummary.put("strictChargeKwh", round4(totStrictCharge));
        totalSummary.put("tripTotalCount", validTrips.size() + microTripCount);
        totalSummary.put("validTripCount", validTrips.size());
        totalSummary.put("microTripCount", microTripCount);
        totalSummary.put("totalRegenSamples", st.totalRegenSamples);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", "available");
        out.put("availableVehicles", vehicleCounts.entrySet().stream()
                .map(e -> Map.of(
                        "vehicleId", e.getKey(),
                        "plateNo", String.valueOf(vehicles.getOrDefault(e.getKey(), Map.of()).getOrDefault("车牌号", e.getKey())),
                        "samples", e.getValue()))
                .toList());
        out.put("summary", totalSummary);
        out.put("selectedDates", selectedDates.stream().map(LocalDate::toString).toList());
        out.put("dailyTable", dailyTable);
        out.put("timeComposition", timeComposition);
        out.put("speedBuckets", speedBuckets);
        out.put("speedTimeDays", speedTimeDays);
        out.put("pedalModes", pedalModes);
        out.put("scatterCurve", scatterCurve);
        out.put("scatterDots", scatterDots);
        out.put("trips", validTrips);
        out.put("chargeWindows", chargeWindows);
        out.put("reconciliation", reconciliation);
        out.put("qualityStats", qualityStats);
        out.put("overviewDays", overviewDays);
        return out;
    }

    private static void processSample(
            Map<String, Object> row,
            long sec,
            long nextSec,
            StreamState st,
            Map<LocalDate, DayAcc> days,
            List<TripAcc> allTrips,
            List<ChargeWinAcc> allChargeWins,
            double[] scatterSum,
            long[] scatterCnt,
            List<ScatterPoint> rawScatter) {
        var zdt = Instant.ofEpochSecond(sec).atZone(ZONE);
        LocalDate d = zdt.toLocalDate();
        int bjHour = zdt.getHour();
        int slot3m = (bjHour * 60 + zdt.getMinute()) / 3;
        DayAcc acc = days.computeIfAbsent(d, DayAcc::new);
        acc.totalRows++;

        Double rawSpd = readSignal(row, "S0101010048", "车速(km/h)");
        Double rawV = readSignal(row, "S0101010034", "电池电压(V)", "S0101010027", "电池参考电压(V)");
        Double rawI = readSignal(row, "S0101010031", "电池放电/充电电流(A)");
        Double rawSoc = readSignal(row, "S0101010028", "电池荷电状态(%)");
        Double rawBrake = readSignal(row, "S0101010016", "制动踏板开度(%)");
        Double rawAccel = readSignal(row, "S0101010019", "加速踏板开度(%)");
        String chargeStatus = readText(row, "S0101010014", "充电状态");
        boolean isChargingStatus = chargeStatus.contains("充电中") || "1".equals(chargeStatus);

        boolean transV = rawV != null && Math.abs(rawV - 6553.5) < 0.05;
        boolean transI = rawI != null && Math.abs(rawI - 5553.5) < 0.05;
        if (transV) acc.startupVoltageTransients++;
        if (transI) acc.startupCurrentTransients++;

        Double vValid = (rawV != null && !transV && rawV >= 100.0 && rawV <= 1000.0) ? rawV : null;
        Double iValid = (rawI != null && !transI && rawI >= -1000.0 && rawI <= 1000.0) ? rawI : null;
        Double sValid = (rawSpd != null && rawSpd >= 0.0 && rawSpd <= 200.0) ? rawSpd : null;
        Double socValid = (rawSoc != null && rawSoc >= 0.0 && rawSoc <= 100.0) ? rawSoc : null;

        if (sValid != null && sValid > 0.0 && vValid == null) acc.missingVoltageInMotionRows++;
        boolean allEmpty = (rawSpd == null && rawV == null && rawI == null);
        if (allEmpty) {
            acc.curEmptyStreak++;
        } else {
            if (acc.curEmptyStreak >= 19) acc.longEmptySegments++;
            else if (acc.curEmptyStreak > 0) acc.shortDropSegments++;
            acc.curEmptyStreak = 0;
        }
        if (sValid != null && vValid != null && iValid != null) acc.validRawAll3Rows++;

        // ffill limit = 1 (仅向后保持最多 1 个丢帧秒 / <= 2 秒)
        Double effV = vValid != null ? vValid : (st.lastVoltSec >= 0 && sec - st.lastVoltSec <= 2 ? st.lastRawVolt : null);
        Double effI = iValid != null ? iValid : (st.lastCurrSec >= 0 && sec - st.lastCurrSec <= 2 ? st.lastRawCurr : null);
        Double effS = sValid != null ? sValid : (st.lastSpeedSec >= 0 && sec - st.lastSpeedSec <= 2 ? st.lastRawSpeed : null);
        if (sValid == null && effS != null && effS > 0.0) acc.speedFilledDrivingRows++;
        if (effS != null && effV != null && effI != null) acc.filledValidRows++;

        double dt = Math.min(2.0, (double) Math.max(1L, nextSec - sec));
        int secondsBeforeMidnight = 86400 - zdt.toLocalTime().toSecondOfDay();
        dt = Math.min(dt, secondsBeforeMidnight);

        // 原始 SOC / 车速统计（严禁前向保持虚增行驶时间）
        if (socValid != null) {
            if (acc.startSoc == null) acc.startSoc = socValid;
            acc.endSoc = socValid;
            st.lastRawSoc = socValid;
        }
        if (sValid != null) {
            if (sValid > acc.maxSpeed) acc.maxSpeed = sValid;
            if (sValid > 0.0) {
                acc.weightedSpeedSum += sValid * dt;
                acc.rawSpeedWeightSec += dt;
                acc.drivingSpeedSec[Math.min(acc.drivingSpeedSec.length - 1, (int) (sValid / 5.0))] += dt;
                if (!st.inMotionForStopStart) {
                    acc.stopStarts++;
                    st.inMotionForStopStart = true;
                }
            } else {
                st.inMotionForStopStart = false;
            }
        }

        // 五态互斥时间归属
        boolean inChargingBucket = (sValid != null && sValid == 0.0 && effI != null && effI < 0.0);
        if (sValid != null && sValid > 0.0) {
            acc.drivingRawSec += dt;
        } else if (inChargingBucket) {
            acc.chargingSec += dt;
        } else if (effS != null && effS == 0.0 && effV != null && effI != null && effI >= 0.0) {
            acc.parkedDeviceOnSec += dt;
        } else if (allEmpty) {
            acc.offEquipmentRows++;
            acc.onlyMainPowerOffSec += dt;
        } else {
            acc.otherSec += dt;
        }

        // Overview 3-min bucket snapshot
        OverviewBucket ov = acc.overviewBuckets.computeIfAbsent(slot3m, unused -> new OverviewBucket());
        if (sValid != null && sValid > ov.maxSpeed) ov.maxSpeed = sValid;
        if (socValid != null) ov.soc = socValid;
        if (inChargingBucket) ov.hasCharge = true;
        if (allEmpty) ov.onlyMainOff = true;

        // 严格不补齐口径（仅记录三字段全有效）
        if (vValid != null && iValid != null && sValid != null) {
            double eStrict = Math.abs(vValid * iValid) * dt / 3_600_000.0;
            if (sValid > 0.0 && iValid < 0.0 && !isChargingStatus) {
                acc.regenStrictKwh += eStrict;
                acc.netEnergyStrictKwh -= eStrict;
            } else if (sValid == 0.0 && iValid < 0.0) {
                acc.chargeStrictKwh += eStrict;
            } else if (iValid > 0.0) {
                acc.netEnergyStrictKwh += eStrict;
            }
        }

        // 主口径（ffill=1）：驱动放电 / 驻车放电 / 再生回收 / 插枪充电
        double sampleNetDelta = 0.0, sampleRegenDelta = 0.0;
        if (effV != null && effI != null && effS != null) {
            acc.hourHasData[bjHour] = true;
            double pKw = Math.abs(effV * effI) / 1000.0;
            double eKwh = pKw * dt / 3600.0;

            if (effS > 0.0 && effI < 0.0 && !isChargingStatus) {
                acc.regenMainKwh += eKwh;
                acc.netEnergyMainKwh -= eKwh;
                acc.regenSec += dt;
                acc.hourRegenKwh[bjHour] += eKwh;
                acc.hourNetKwh[bjHour] -= eKwh;
                sampleRegenDelta = eKwh;
                sampleNetDelta = -eKwh;

                if (pKw > acc.peakRegenPowerKw) {
                    acc.peakRegenPowerKw = pKw;
                    acc.peakRegenCurrentA = Math.abs(effI);
                }
                if (pKw > st.peakPowerKw) {
                    st.peakPowerKw = pKw;
                    st.peakCurrentA = Math.abs(effI);
                    st.peakSpeed = effS;
                    st.lastPeakSec = sec;
                }
                int bIdx = Math.min(6, (int) (effS / 10.0));
                acc.speedBucketKwh[bIdx] += eKwh;
                acc.speedBucketSec[bIdx] += dt;

                int sBin = Math.min(scatterSum.length - 1, (int) (effS / 5.0));
                acc.regenSpeedSec[sBin] += dt;
                scatterSum[sBin] += pKw;
                scatterCnt[sBin]++;

                double br = rawBrake != null ? rawBrake : (st.lastRawBrake != null ? st.lastRawBrake : 0.0);
                double ac = rawAccel != null ? rawAccel : (st.lastRawAccel != null ? st.lastRawAccel : 0.0);
                int pIdx = br > 0.0 ? 0 : (ac > 0.0 ? 1 : 2);
                String modeStr = pIdx == 0 ? "制动回收" : (pIdx == 1 ? "带油门回收" : "滑行回收");
                acc.pedalKwh[pIdx] += eKwh;
                acc.pedalSec[pIdx] += dt;
                st.totalRegenSamples++;
                rawScatter.add(new ScatterPoint(effS, pKw, modeStr));
            } else if (effS > 0.0 && effI > 0.0) {
                acc.drivingDischargeMainKwh += eKwh;
                acc.netEnergyMainKwh += eKwh;
                acc.hourNetKwh[bjHour] += eKwh;
                sampleNetDelta = eKwh;
            } else if (effS == 0.0 && effI > 0.0) {
                acc.parkedDischargeMainKwh += eKwh;
                acc.netEnergyMainKwh += eKwh;
                acc.hourNetKwh[bjHour] += eKwh;
                sampleNetDelta = eKwh;
            } else if (effS == 0.0 && effI < 0.0) {
                acc.chargeMainKwh += eKwh;
                acc.chargeSec += dt;
                if (st.activeCharge != null && (sec - st.activeCharge.endSec > 120 || !st.activeCharge.date.equals(d))) {
                    allChargeWins.add(st.activeCharge);
                    st.activeCharge = null;
                }
                if (st.activeCharge == null) {
                    st.activeCharge = new ChargeWinAcc(d, sec);
                    st.activeCharge.startSoc = socValid != null ? socValid : st.lastRawSoc;
                }
                st.activeCharge.endSec = sec;
                st.activeCharge.chargeKwh += eKwh;
                st.activeCharge.voltageSum += effV;
                st.activeCharge.count++;
                if (pKw > st.activeCharge.peakPowerKw) st.activeCharge.peakPowerKw = pKw;
                if (socValid != null) st.activeCharge.endSoc = socValid;
            }
        }

        // 行程切分（rawSpeed > 0 连续段，间隔 > 180 秒断开）
        if (sValid != null && sValid > 0.0) {
            if (st.activeTrip != null && (sec - st.activeTrip.endSec > 180 || !st.activeTrip.date.equals(d))) {
                allTrips.add(st.activeTrip);
                st.activeTrip = null;
            }
            if (st.activeTrip == null) st.activeTrip = new TripAcc(d, sec);
            st.activeTrip.endSec = sec;
            st.activeTrip.durationSec += dt;
            st.activeTrip.distanceKm += sValid * dt / 3600.0;
            st.activeTrip.regenKwh += sampleRegenDelta;
            st.activeTrip.netEnergyKwh += sampleNetDelta;
            if (st.activeTrip.stoppedState) {
                st.activeTrip.stopStarts++;
                st.activeTrip.stoppedState = false;
            }
        } else if (st.activeTrip != null && sec - st.activeTrip.endSec <= 180 && st.activeTrip.date.equals(d)) {
            st.activeTrip.netEnergyKwh += sampleNetDelta;
            st.activeTrip.stoppedState = true;
        }

        // 更新上一条有效原始值以供下秒 ffill(limit=1) 使用
        if (sValid != null) { st.lastRawSpeed = sValid; st.lastSpeedSec = sec; }
        if (vValid != null) { st.lastRawVolt = vValid; st.lastVoltSec = sec; }
        if (iValid != null) { st.lastRawCurr = iValid; st.lastCurrSec = sec; }
        if (rawBrake != null) st.lastRawBrake = rawBrake;
        if (rawAccel != null) st.lastRawAccel = rawAccel;
    }

    private static Double readSignal(Map<String, Object> row, String... keys) {
        for (String k : keys) {
            Double v = nullableNum(row.get(k));
            if (v != null) return v;
        }
        return null;
    }

    private static String readText(Map<String, Object> row, String... keys) {
        for (String k : keys) {
            Object v = row.get(k);
            if (v != null) {
                String s = String.valueOf(v).trim();
                if (!s.isEmpty() && !"null".equalsIgnoreCase(s)) return s;
            }
        }
        return "";
    }

    private static Map<String, Object> unavailable(String reason) {
        return Map.of("status", "unavailable", "reason", reason);
    }

    static List<LocalDate> selectedDates(String value, QueryWindow range) {
        if (value.isBlank()) return List.of();
        var tokens = value.split(",", -1);
        if (tokens.length > 31) throw new BusinessFault("QUERY_INVALID", "最多可勾选 31 个分析日期");
        var dates = new TreeSet<LocalDate>();
        try {
            for (String token : tokens) {
                LocalDate date = LocalDate.parse(token.trim());
                if (date.atStartOfDay(ZONE).toInstant().isBefore(range.from())
                        || date.plusDays(1).atStartOfDay(ZONE).toInstant().isAfter(range.to())) {
                    throw new BusinessFault("QUERY_INVALID", "分析日期须在报告时间范围内");
                }
                dates.add(date);
            }
        } catch (DateTimeException e) {
            throw new BusinessFault("QUERY_INVALID", "能量回收分析日期格式无效");
        }
        return List.copyOf(dates);
    }

    private static List<Map<String, Object>> buildHourCells(DayAcc acc) {
        List<Map<String, Object>> list = new ArrayList<>(24);
        for (int h = 0; h < 24; h++) {
            list.add(Map.of(
                    "hour", h,
                    "hasData", acc.hourHasData[h],
                    "regenKwh", acc.hourHasData[h] ? round2(acc.hourRegenKwh[h]) : 0.0,
                    "netEnergyKwh", acc.hourHasData[h] ? round2(acc.hourNetKwh[h]) : 0.0));
        }
        return list;
    }

    private static Double nullableNum(Object val) {
        if (val == null) return null;
        if (val instanceof Number n) return Double.isFinite(n.doubleValue()) ? n.doubleValue() : null;
        String s = String.valueOf(val).trim();
        if (s.isEmpty() || "—".equals(s)) return null;
        try {
            double v = Double.parseDouble(s);
            return Double.isFinite(v) ? v : null;
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static double parseNum(Object val) {
        Double n = nullableNum(val);
        return n != null ? n : 0.0;
    }

    private static double parseDurationMinutes(Object val) {
        if (val == null) return 0.0;
        if (val instanceof Number n) return Math.max(0.0, n.doubleValue());
        String s = String.valueOf(val).trim();
        if (s.contains(":")) {
            String[] parts = s.split(":");
            try {
                if (parts.length == 3) {
                    return Long.parseLong(parts[0]) * 60.0 + Long.parseLong(parts[1]) + Long.parseLong(parts[2]) / 60.0;
                }
            } catch (NumberFormatException ignored) {}
        }
        return Math.max(0.0, parseNum(val));
    }

    private static double round1(double v) { return round(v, 1); }
    private static double round2(double v) { return round(v, 2); }
    private static double round3(double v) { return round(v, 3); }
    private static double round4(double v) { return round(v, 4); }
    private static double round(double v, int scale) {
        return Double.isFinite(v) ? BigDecimal.valueOf(v).setScale(scale, RoundingMode.HALF_UP).doubleValue() : 0.0;
    }
}
