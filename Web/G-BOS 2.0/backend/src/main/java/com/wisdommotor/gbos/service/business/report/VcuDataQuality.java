package com.wisdommotor.gbos.service.business.report;

import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.PriorityQueue;

/** 逐秒核查已同步的整车控制器报文，同一车辆各连续日期共用前后端点。 */
final class VcuDataQuality {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss").withZone(ZONE);
    private static final String SYSTEM = "vehicleControlUnit";
    private static final String DCDC = "S0101010007";
    private static final String RUNNING = "运行";
    private static final int GAP_SECONDS = 60;
    private static final int MAX_VEHICLE_DAYS = 31;
    private static final int MAX_DETAILS = 50;

    enum Kind { RUNNING_PACKET, PACKET, RUNNING_SIGNAL }

    record Gap(String vehicle, String from, String to, long seconds, Kind kind,
               String before, String after, long recordsWithoutSignal) {}

    record Day(LocalDate date, long records, long dcdcPresent, long running, long stopped,
               int vehiclesWithoutRecords, int vehiclesWithoutDcdc, int packetGaps,
               int runningPacketGaps, int signalGaps) {}

    record Coverage(String vehicle, LocalDate date, long records) {}

    record Result(int thresholdSeconds, int requestedVehicles, int vehiclesWithArchive, int checkedVehicles,
                  List<Day> days, List<Coverage> missingDays, List<Gap> gaps) {}

    /** 车队分析限制逐秒解码量，并独立返回有归档和已核查的车辆数。 */
    static Result analyze(RequestIdentity who, OriginalHistoryService source,
                          Map<String, Map<String, Object>> vehicles, QueryWindow range, List<LocalDate> selectedDates) {
        var first = range.from().atZone(ZONE).toLocalDate();
        var last = range.to().minusNanos(1).atZone(ZONE).toLocalDate();
        var dates = selectedDates.isEmpty() ? first.datesUntil(last.plusDays(1)).toList() : selectedDates;
        var windows = windows(dates, range);
        List<String> available = source == null ? List.of()
                : source.vehiclesWithSignals(who, SYSTEM, List.copyOf(vehicles.keySet()), windows);
        int limit = Math.max(1, MAX_VEHICLE_DAYS / dates.size());
        var checked = available.stream().limit(limit).toList();
        var days = new LinkedHashMap<LocalDate, DailyCount>();
        dates.forEach(date -> days.put(date, new DailyCount()));
        var missing = new ArrayList<Coverage>();
        var gaps = new GapDetails();
        for (String id : checked) {
            var label = Objects.toString(vehicles.get(id).get("车牌号"), id);
            var audit = new VehicleAudit(label, dates, gaps);
            for (var window : windows) {
                source.streamFullSeconds(who, SYSTEM, id, window, rows -> rows.forEach(audit::accept));
                audit.finishWindow();
            }
            audit.days.forEach((date, day) -> {
                days.get(date).add(day);
                if (day.dcdcPresent == 0) missing.add(new Coverage(label, date, day.records));
            });
        }
        return new Result(GAP_SECONDS, vehicles.size(), available.size(), checked.size(),
                days.entrySet().stream().map(entry -> entry.getValue().result(entry.getKey())).toList(),
                List.copyOf(missing), gaps.results());
    }

    /** 合并连续日期，跨越未勾选日期时重置端点。 */
    private static List<QueryWindow> windows(List<LocalDate> dates, QueryWindow range) {
        var windows = new ArrayList<QueryWindow>();
        for (int first = 0; first < dates.size();) {
            int last = first;
            while (last + 1 < dates.size() && dates.get(last).plusDays(1).equals(dates.get(last + 1))) last++;
            var from = dates.get(first).atStartOfDay(ZONE).toInstant();
            var to = dates.get(last).plusDays(1).atStartOfDay(ZONE).toInstant();
            windows.add(new QueryWindow(from.isBefore(range.from()) ? range.from() : from,
                    to.isAfter(range.to()) ? range.to() : to));
            first = last + 1;
        }
        return windows;
    }

    private static final class DailyCount {
        long records, dcdcPresent, running, stopped;
        int vehiclesWithoutRecords, vehiclesWithoutDcdc, packetGaps, runningPacketGaps, signalGaps;

        void add(DailyCount day) {
            records += day.records;
            dcdcPresent += day.dcdcPresent;
            running += day.running;
            stopped += day.stopped;
            if (day.records == 0) vehiclesWithoutRecords++;
            else if (day.dcdcPresent == 0) vehiclesWithoutDcdc++;
            packetGaps += day.packetGaps;
            runningPacketGaps += day.runningPacketGaps;
            signalGaps += day.signalGaps;
        }

        Day result(LocalDate date) {
            return new Day(date, records, dcdcPresent, running, stopped, vehiclesWithoutRecords,
                    vehiclesWithoutDcdc, packetGaps, runningPacketGaps, signalGaps);
        }
    }

    private record Sample(long second, String state) {
        boolean running() { return RUNNING.equals(state); }
        String time() { return TIME.format(Instant.ofEpochSecond(second)); }
    }

    private static final class VehicleAudit {
        private final String vehicle;
        private final GapDetails gaps;
        private final Map<LocalDate, DailyCount> days = new LinkedHashMap<>();
        private Sample pending, prior, priorSignal;
        private DailyCount day;
        private LocalDate observedDate;
        private long dayEnd = Long.MIN_VALUE;
        private long rowsWithoutSignal;

        VehicleAudit(String vehicle, List<LocalDate> dates, GapDetails gaps) {
            this.vehicle = vehicle;
            this.gaps = gaps;
            dates.forEach(date -> days.put(date, new DailyCount()));
        }

        /** 同秒多行合成一个观测点，优先使用已记录的状态。 */
        void accept(Map<String, Object> row) {
            long second = ((Number) row.get("_epochSec")).longValue();
            String value = Objects.toString(row.get(DCDC), "").strip();
            String state = value.isEmpty() || "—".equals(value) ? null : value;
            if (pending != null && second == pending.second()) {
                if (pending.state() == null && state != null) pending = new Sample(second, state);
                else if (state != null && !state.equals(pending.state())) pending = new Sample(second, "状态冲突");
                return;
            }
            if (pending != null) observe(pending);
            pending = new Sample(second, state);
        }

        /** 刷新最后一秒，避免在间隔日期之间生成伪缺口。 */
        void finishWindow() {
            if (pending != null) observe(pending);
            pending = prior = priorSignal = null;
            rowsWithoutSignal = 0;
        }

        private void observe(Sample current) {
            if (current.second() >= dayEnd) {
                var date = Instant.ofEpochSecond(current.second()).atZone(ZONE).toLocalDate();
                // 整日没有已同步报文时记录覆盖缺失，前后报文分属两个核查区间。
                if (observedDate != null && date.isAfter(observedDate.plusDays(1))) {
                    prior = priorSignal = null;
                    rowsWithoutSignal = 0;
                }
                observedDate = date;
                day = days.get(date);
                dayEnd = date.plusDays(1).atStartOfDay(ZONE).toEpochSecond();
            }
            day.records++;
            if (prior != null && current.second() - prior.second() >= GAP_SECONDS) {
                day.packetGaps++;
                boolean bothRunning = prior.running() && current.running();
                if (bothRunning) day.runningPacketGaps++;
                recordGap(prior, current, bothRunning ? Kind.RUNNING_PACKET : Kind.PACKET, 0);
            }
            if (current.state() == null) {
                rowsWithoutSignal++;
            } else {
                day.dcdcPresent++;
                if (current.running()) day.running++;
                if ("停机".equals(current.state())) day.stopped++;
                if (priorSignal != null && priorSignal.running() && current.running() && rowsWithoutSignal > 0
                        && current.second() - priorSignal.second() >= GAP_SECONDS) {
                    day.signalGaps++;
                    recordGap(priorSignal, current, Kind.RUNNING_SIGNAL, rowsWithoutSignal);
                }
                priorSignal = current;
                rowsWithoutSignal = 0;
            }
            prior = current;
        }

        private void recordGap(Sample before, Sample after, Kind kind, long inBetween) {
            gaps.add(new Gap(vehicle, before.time(), after.time(), after.second() - before.second(), kind,
                    before.state(), after.state(), inBetween));
        }
    }

    /** 保留最长的案例，并给每一类单独的明细额度。逐日和总体计数仍保留全部。 */
    private static final class GapDetails {
        private static final Comparator<Gap> ORDER = Comparator.comparingLong(Gap::seconds)
                .thenComparing(Gap::from).thenComparing(Gap::vehicle);
        private final Map<Kind, PriorityQueue<Gap>> detail = new java.util.EnumMap<>(Kind.class);

        void add(Gap gap) {
            var queue = detail.computeIfAbsent(gap.kind(), ignored -> new PriorityQueue<>(ORDER));
            queue.add(gap);
            if (queue.size() > MAX_DETAILS) queue.remove();
        }

        List<Gap> results() {
            return detail.values().stream().flatMap(PriorityQueue::stream)
                    .sorted(Comparator.comparing(Gap::kind).thenComparing(ORDER.reversed())).toList();
        }
    }
}
