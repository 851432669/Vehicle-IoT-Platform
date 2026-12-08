package com.wisdommotor.gbos.mapper.business.telemetry;

import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class OriginalHistoryMapper {
    private static final String VEHICLE_JOIN = """
            JOIN gb2_vehicle v ON v.id=h.vehicle_id
                AND v.tenant_id=h.tenant_id AND v.dept_id=h.dept_id
            """;
    // A daily batch retains its original row order and receipt. Linked rows follow the vehicle's current scope.
    private static final String REPORT_VEHICLE_JOIN = """
            JOIN gb2_vehicle v ON v.id=h.vehicle_id AND v.tenant_id=h.tenant_id
            """;
    private final JdbcTemplate jdbc;

    public OriginalHistoryMapper(DataSource source) {
        this.jdbc = new JdbcTemplate(source);
    }

    public record Key(String vehicle, long minute) {}
    public record Minute(Key key, byte[] seconds) {}
    public record ReportRow(String vehicle, LocalDate date, int ordinal, String json) {}
    public record KindReportRow(String vehicle, String kind, LocalDate date, int ordinal, String json) {}
    private record Payload(Key key, byte[] bytes) {}

    /** 仅查找有原站整车控制器分钟块的授权车辆，避免为无明细车辆解压归档。 */
    public List<String> vehiclesWithSignals(RequestIdentity who, String system, List<String> vehicles,
                                            List<QueryWindow> windows) {
        if (vehicles.isEmpty() || windows.isEmpty()) return List.of();
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId(), system));
        var ranges = new ArrayList<String>();
        for (var window : windows) {
            ranges.add("(h.minute_epoch>=? AND h.minute_epoch<?)");
            args.add(Math.floorDiv(window.from().getEpochSecond(), 60) * 60);
            args.add(Math.floorDiv(window.to().minusNanos(1).getEpochSecond(), 60) * 60 + 60);
        }
        args.addAll(vehicles);
        String placeholders = String.join(",", Collections.nCopies(vehicles.size(), "?"));
        return jdbc.queryForList("""
                SELECT v.id FROM gb2_vehicle v WHERE EXISTS (
                    SELECT 1 FROM gb2_original_signal_minute h
                    WHERE h.vehicle_id=v.id AND h.tenant_id=v.tenant_id AND h.dept_id=v.dept_id
                      AND h.tenant_id=? AND h.dept_id=? AND h.system_name=? AND (
                """ + String.join(" OR ", ranges) + ")) AND v.id IN (" + placeholders + ") ORDER BY v.id",
                String.class, args.toArray());
    }

    public List<Minute> minutes(RequestIdentity who, String system, String vehicle, long first, long end) {
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId(), system, first, end));
        String condition = forVehicle(vehicle, args);
        return jdbc.query("""
                SELECT h.vehicle_id,h.minute_epoch,h.second_index FROM gb2_original_signal_minute h
                """ + VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND h.dept_id=? AND h.system_name=? AND h.minute_epoch>=? AND h.minute_epoch<?
                """ + condition + " ORDER BY h.minute_epoch DESC,h.vehicle_id",
                (row, number) -> new Minute(new Key(row.getString(1), row.getLong(2)), row.getBytes(3)),
                args.toArray());
    }

    public List<Minute> minuteIndex(
            RequestIdentity who, String system, List<String> vehicles, long first, long end) {
        if (vehicles == null || vehicles.isEmpty()) return List.of();
        if (vehicles.size() == 1) return minutes(who, system, vehicles.getFirst(), first, end);
        if (vehicles.size() > 200) {
            var allowed = java.util.Set.copyOf(vehicles);
            return minutes(who, system, "", first, end).stream()
                    .filter(item -> allowed.contains(item.key().vehicle()))
                    .toList();
        }
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId(), system, first, end));
        args.addAll(vehicles);
        String placeholders = String.join(",", Collections.nCopies(vehicles.size(), "?"));
        return jdbc.query("""
                SELECT h.vehicle_id,h.minute_epoch,h.second_index FROM gb2_original_signal_minute h
                """ + VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND h.dept_id=? AND h.system_name=? AND h.minute_epoch>=? AND h.minute_epoch<?
                  AND h.vehicle_id IN (""" + placeholders + ") ORDER BY h.minute_epoch DESC,h.vehicle_id",
                (row, number) -> new Minute(new Key(row.getString(1), row.getLong(2)), row.getBytes(3)),
                args.toArray());
    }

    public Map<Key, byte[]> payloads(RequestIdentity who, String system, List<Key> keys) {
        if (keys.isEmpty()) return Map.of();
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId(), system));
        for (Key key : keys) {
            args.add(key.vehicle());
            args.add(key.minute());
        }
        String tuples = String.join(",", Collections.nCopies(keys.size(), "(?,?)"));
        return jdbc.query("""
                SELECT h.vehicle_id,h.minute_epoch,h.payload FROM gb2_original_signal_minute h
                """ + VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND h.dept_id=? AND h.system_name=?
                  AND (h.vehicle_id,h.minute_epoch) IN (
                """ + tuples + ")",
                (row, number) -> new Payload(new Key(row.getString(1), row.getLong(2)), row.getBytes(3)),
                args.toArray()).stream().collect(Collectors.toMap(Payload::key, Payload::bytes));
    }

    public List<ReportRow> report(RequestIdentity who, String kind, String vehicle, LocalDate from, LocalDate to) {
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId(), kind, from, to));
        String condition = forVehicle(vehicle, args);
        return jdbc.query("""
                SELECT h.vehicle_id,h.report_date,h.source_row,h.payload FROM gb2_original_daily_report h
                """ + REPORT_VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND v.dept_id=? AND h.report_kind=? AND h.report_date>=? AND h.report_date<?
                """ + condition + " ORDER BY h.report_date DESC,h.source_row ASC",
                (row, number) -> new ReportRow(row.getString(1), row.getObject(2, LocalDate.class),
                        row.getInt(3), row.getString(4)), args.toArray());
    }

    public record SourceReportPage(List<ReportRow> rows, long total) {}

    public record SourceReportDay(String kind, LocalDate date, long rows) {}

    public List<SourceReportDay> sourceCoverage(RequestIdentity who, LocalDate from, LocalDate through) {
        return jdbc.query("""
                SELECT report_kind,report_date,COUNT(*) FROM gb2_original_daily_report
                WHERE tenant_id=? AND dept_id=? AND report_date BETWEEN ? AND ?
                  AND report_kind IN ('source-running','source-alarm-events','source-offline','energy','charge','fault','alarm-stat')
                GROUP BY report_kind,report_date ORDER BY report_date DESC,report_kind
                """, (row, index) -> new SourceReportDay(row.getString(1), row.getObject(2, LocalDate.class), row.getLong(3)),
                who.tenantId(), who.deptId(), from, through);
    }

    public record LinkedVehicleRow(String plateNo, String vehicleId, String valuesJson) {}

    public void insertSourceVehicle(RequestIdentity who, String id, String plateNo, String json) {
        jdbc.update("""
                INSERT INTO gb2_vehicle (id,tenant_id,dept_id,plate_no,energy_type)
                VALUES (?,?,?,?,'未设置')
                """, id, who.tenantId(), who.deptId(), plateNo);
        jdbc.update("""
                INSERT INTO gb2_vehicle_profile
                  (id,tenant_id,dept_id,kind,vehicle_id,natural_key,occurred_at,values_json)
                VALUES (?,?,?,'vehicle',?,?,CURRENT_TIMESTAMP,?)
                """, id, who.tenantId(), who.deptId(), id, id, json);
    }

    public int linkArchivedReports(RequestIdentity who, String localId, String externalId, String plateNo) {
        return jdbc.update("""
                UPDATE gb2_original_daily_report SET vehicle_id=?
                WHERE tenant_id=? AND dept_id=? AND vehicle_id IS NULL
                  AND (
                    (report_kind IN ('energy','charge','fault','alarm-stat')
                        AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$."vehicleId"'))=?)
                    OR (report_kind IN ('source-running','source-alarm-events','source-offline')
                        AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$."_sourceVehicle"'))=?)
                  )
                """, localId, who.tenantId(), who.deptId(), externalId, plateNo);
    }

    public List<LinkedVehicleRow> linkedVehicleProfiles(RequestIdentity who) {
        return jdbc.query("""
                SELECT v.plate_no, v.id, p.values_json FROM gb2_vehicle v
                JOIN gb2_vehicle_profile p ON p.vehicle_id=v.id AND p.tenant_id=v.tenant_id AND p.dept_id=v.dept_id
                WHERE v.tenant_id=? AND p.kind='vehicle'
                """, (row, index) -> new LinkedVehicleRow(row.getString(1), row.getString(2), row.getString(3)),
                who.tenantId());
    }

    public List<String> lockSourceDay(RequestIdentity who, String kind, LocalDate day) {
        return jdbc.queryForList("""
                SELECT payload FROM gb2_original_daily_report
                WHERE tenant_id=? AND dept_id=? AND report_kind=? AND report_date=?
                ORDER BY source_row FOR UPDATE
                """, String.class, who.tenantId(), who.deptId(), kind, day);
    }

    public Map<String, String> linkedSourceVehicles(RequestIdentity who) {
        return jdbc.query("""
                SELECT COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(p.values_json, '$."原平台车牌号"')), ''), v.plate_no), v.id
                FROM gb2_vehicle v
                JOIN gb2_vehicle_profile p ON p.vehicle_id=v.id AND p.tenant_id=v.tenant_id AND p.dept_id=v.dept_id
                WHERE v.tenant_id=? AND p.kind='vehicle'
                  AND JSON_EXTRACT(p.values_json, '$."原平台车辆ID"') IS NOT NULL
                """, (row, index) -> Map.entry(row.getString(1), row.getString(2)), who.tenantId())
                .stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (left, right) -> left));
    }

    public record SourceReportInput(String vehicleId, String json) {}

    public void insertSourceDay(RequestIdentity who, String kind, LocalDate day, List<SourceReportInput> rows) {
        var args = new ArrayList<Object[]>(rows.size());
        int ordinal = 0;
        for (var row : rows) {
            args.add(new Object[]{who.tenantId(), who.deptId(), kind, day, ++ordinal, row.vehicleId(), row.json()});
        }
        jdbc.batchUpdate("""
                INSERT INTO gb2_original_daily_report
                  (tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload)
                VALUES (?,?,?,?,?,?,?)
                """, args);
    }

    public SourceReportPage sourceReports(RequestIdentity who, String kind, LocalDate from, LocalDate through,
                                          String vehicle, long offset, int pageSize) {
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId(), kind, from, through));
        String scope = """
                FROM gb2_original_daily_report h
                LEFT JOIN gb2_vehicle v ON v.tenant_id=h.tenant_id AND v.id=h.vehicle_id
                WHERE h.tenant_id=? AND COALESCE(v.dept_id,h.dept_id)=? AND h.report_kind=? AND h.report_date BETWEEN ? AND ?
                """;
        if (!vehicle.isBlank()) {
            scope += " AND LOCATE(?, JSON_UNQUOTE(JSON_EXTRACT(h.payload, '$._sourceVehicle'))) > 0 ";
            args.add(vehicle);
        }
        Long count = jdbc.queryForObject("SELECT COUNT(*) " + scope, Long.class, args.toArray());
        if (count == null || offset >= count) return new SourceReportPage(List.of(), count == null ? 0 : count);
        args.add(pageSize);
        args.add(offset);
        var rows = jdbc.query("SELECT h.vehicle_id,h.report_date,h.source_row,h.payload " + scope
                        + " ORDER BY h.report_date DESC,h.source_row ASC LIMIT ? OFFSET ?",
                (row, number) -> new ReportRow(row.getString(1), row.getObject(2, LocalDate.class),
                        row.getInt(3), row.getString(4)), args.toArray());
        return new SourceReportPage(rows, count);
    }

    public List<KindReportRow> dailyReportsByVehicles(
            RequestIdentity who, List<String> kinds, List<String> vehicles, LocalDate from, LocalDate to) {
        if (kinds == null || kinds.isEmpty() || vehicles == null || vehicles.isEmpty()) return List.of();
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId()));
        args.addAll(kinds);
        args.add(from);
        args.add(to);
        String kindPlaceholders = String.join(",", Collections.nCopies(kinds.size(), "?"));
        String vehicleFilter = "";
        if (vehicles.size() == 1) {
            vehicleFilter = " AND h.vehicle_id=? ";
            args.add(vehicles.getFirst());
        } else if (vehicles.size() <= 200) {
            vehicleFilter = " AND h.vehicle_id IN (" + String.join(",", Collections.nCopies(vehicles.size(), "?")) + ") ";
            args.addAll(vehicles);
        }
        var rows = jdbc.query("""
                SELECT h.vehicle_id,h.report_kind,h.report_date,h.source_row,h.payload FROM gb2_original_daily_report h
                """ + REPORT_VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND v.dept_id=? AND h.report_kind IN (""" + kindPlaceholders + """
                ) AND h.report_date>=? AND h.report_date<?
                """ + vehicleFilter + " ORDER BY h.report_date DESC,h.source_row ASC",
                (row, number) -> new KindReportRow(
                        row.getString(1),
                        row.getString(2),
                        row.getObject(3, LocalDate.class),
                        row.getInt(4),
                        row.getString(5)),
                args.toArray());
        if (vehicles.size() <= 200) return rows;
        var allowed = java.util.Set.copyOf(vehicles);
        return rows.stream().filter(r -> allowed.contains(r.vehicle())).toList();
    }

    public List<ReportRow> sourceReportsForRegistered(
            RequestIdentity who, String kind, LocalDate from, LocalDate through, String vehicle) {
        var args = new ArrayList<Object>(List.of(who.tenantId(), who.deptId(), kind, from, through));
        String condition = forVehicle(vehicle, args);
        return jdbc.query("""
                SELECT h.vehicle_id,h.report_date,h.source_row,h.payload FROM gb2_original_daily_report h
                """ + REPORT_VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND v.dept_id=? AND h.report_kind=? AND h.report_date BETWEEN ? AND ?
                """ + condition + " ORDER BY h.report_date DESC,h.source_row ASC",
                (row, number) -> new ReportRow(row.getString(1), row.getObject(2, LocalDate.class),
                        row.getInt(3), row.getString(4)), args.toArray());
    }

    public record SignalMinuteInput(long minuteEpoch, byte[] secondIndex, byte[] payload) {}
    public record SignalChunkRow(String vehicleId, String plateNo, String kind, LocalDate date, String json) {}
    public record SignalDayCount(String vehicleId, long dayEpoch, long systemsCount, long minuteCount) {}

    public Long lockSignalVehicleOwner(String tenant, String vehicle) {
        return jdbc.queryForList("SELECT dept_id FROM gb2_vehicle WHERE tenant_id=? AND id=? FOR UPDATE",
                Long.class, tenant, vehicle).stream().findFirst().orElse(null);
    }

    public void upsertSignalMinutes(
            RequestIdentity who, String vehicleId, String systemName, List<SignalMinuteInput> rows) {
        if (rows == null || rows.isEmpty()) return;
        for (int start = 0; start < rows.size(); start += 200) {
            var slice = rows.subList(start, Math.min(start + 200, rows.size()));
            var deleteArgs = new ArrayList<Object>(4 + slice.size());
            deleteArgs.add(who.tenantId());
            deleteArgs.add(who.deptId());
            deleteArgs.add(vehicleId);
            deleteArgs.add(systemName);
            for (var r : slice) deleteArgs.add(r.minuteEpoch());
            String placeholders = String.join(",", Collections.nCopies(slice.size(), "?"));
            jdbc.update("""
                    DELETE FROM gb2_original_signal_minute
                    WHERE tenant_id=? AND dept_id=? AND vehicle_id=? AND system_name=?
                      AND minute_epoch IN (""" + placeholders + ")", deleteArgs.toArray());
            var insertArgs = new ArrayList<Object[]>(slice.size());
            for (var r : slice) {
                insertArgs.add(new Object[]{
                        who.tenantId(), who.deptId(), vehicleId, systemName,
                        r.minuteEpoch(), r.secondIndex(), r.payload()
                });
            }
            jdbc.batchUpdate("""
                    INSERT INTO gb2_original_signal_minute
                      (tenant_id,dept_id,vehicle_id,system_name,minute_epoch,second_index,payload)
                    VALUES (?,?,?,?,?,?,?)
                    """, insertArgs);
        }
    }

    public boolean hasSignalChunk(RequestIdentity who, String chunkKind, String vehicleId, LocalDate day) {
        Long count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM gb2_original_daily_report
                WHERE tenant_id=? AND dept_id=? AND report_kind=? AND vehicle_id=? AND report_date=?
                """, Long.class, who.tenantId(), who.deptId(), chunkKind, vehicleId, day);
        return count != null && count > 0;
    }

    public void upsertSignalChunkReceipt(
            RequestIdentity who, String chunkKind, String vehicleId, LocalDate day, String payloadJson) {
        var existing = jdbc.queryForList("""
                SELECT source_row FROM gb2_original_daily_report
                WHERE tenant_id=? AND dept_id=? AND report_kind=? AND report_date=? AND vehicle_id=?
                FOR UPDATE
                """, Integer.class, who.tenantId(), who.deptId(), chunkKind, day, vehicleId);
        if (!existing.isEmpty()) {
            jdbc.update("""
                    UPDATE gb2_original_daily_report SET payload=?
                    WHERE tenant_id=? AND dept_id=? AND report_kind=? AND report_date=? AND source_row=?
                    """, payloadJson, who.tenantId(), who.deptId(), chunkKind, day, existing.getFirst());
            return;
        }
        var rows = jdbc.queryForList("""
                SELECT source_row FROM gb2_original_daily_report
                WHERE tenant_id=? AND dept_id=? AND report_kind=? AND report_date=?
                ORDER BY source_row DESC FOR UPDATE
                """, Integer.class, who.tenantId(), who.deptId(), chunkKind, day);
        int nextRow = (rows.isEmpty() ? 0 : rows.getFirst()) + 1;
        jdbc.update("""
                INSERT INTO gb2_original_daily_report
                  (tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload)
                VALUES (?,?,?,?,?,?,?)
                """, who.tenantId(), who.deptId(), chunkKind, day, nextRow, vehicleId, payloadJson);
    }

    public List<SignalChunkRow> signalChunkReceipts(RequestIdentity who, LocalDate from, LocalDate through) {
        return jdbc.query("""
                SELECT h.vehicle_id, v.plate_no, h.report_kind, h.report_date, h.payload
                FROM gb2_original_daily_report h
                """ + VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND h.report_date BETWEEN ? AND ?
                  AND h.report_kind IN ('signal-sync','signal-chunk-0','signal-chunk-1','signal-chunk-2','signal-chunk-3')
                ORDER BY h.report_date DESC, h.vehicle_id, h.report_kind
                """, (row, index) -> new SignalChunkRow(
                        row.getString(1), row.getString(2), row.getString(3),
                        row.getObject(4, LocalDate.class), row.getString(5)),
                who.tenantId(), from, through);
    }

    public List<SignalChunkRow> verifiedSignalReceipts(
            RequestIdentity who, LocalDate from, LocalDate through, String vehicleId) {
        String scope = vehicleId.isBlank() ? "" : " AND h.vehicle_id=?";
        var args = new ArrayList<Object>(List.of(who.tenantId(), from, through));
        if (!vehicleId.isBlank()) args.add(vehicleId);
        return jdbc.query("""
                SELECT h.vehicle_id, v.plate_no, h.report_kind, h.report_date, h.payload
                FROM gb2_original_daily_report h
                """ + VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND h.report_date BETWEEN ? AND ?
                  AND h.report_kind='signal-sync'
                """ + scope, (row, index) -> new SignalChunkRow(
                        row.getString(1), row.getString(2), row.getString(3),
                        row.getObject(4, LocalDate.class), row.getString(5)), args.toArray());
    }

    public String lockSignalReceipt(RequestIdentity who, String chunkKind, String vehicleId, LocalDate day) {
        var rows = jdbc.queryForList("""
                SELECT payload FROM gb2_original_daily_report
                WHERE tenant_id=? AND dept_id=? AND report_kind=? AND report_date=? AND vehicle_id=?
                FOR UPDATE
                """, String.class, who.tenantId(), who.deptId(), chunkKind, day, vehicleId);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    public record SignalSystemDay(String vehicleId, long dayEpoch, String systemName, long minuteCount) {}

    public List<SignalSystemDay> signalDaySystems(RequestIdentity who, long firstEpoch, long endEpoch) {
        return jdbc.query("""
                SELECT h.vehicle_id, FLOOR((h.minute_epoch + 28800) / 86400) AS day_epoch,
                       h.system_name, COUNT(*) AS minute_count
                FROM gb2_original_signal_minute h
                """ + VEHICLE_JOIN + """
                WHERE h.tenant_id=? AND h.minute_epoch>=? AND h.minute_epoch<?
                GROUP BY h.vehicle_id, FLOOR((h.minute_epoch + 28800) / 86400), h.system_name
                """, (row, index) -> new SignalSystemDay(
                        row.getString(1), row.getLong(2), row.getString(3), row.getLong(4)),
                who.tenantId(), firstEpoch, endEpoch);
    }

    private static String forVehicle(String vehicle, List<Object> args) {
        if (vehicle.isBlank()) return "";
        args.add(vehicle);
        return " AND h.vehicle_id=? ";
    }
}
