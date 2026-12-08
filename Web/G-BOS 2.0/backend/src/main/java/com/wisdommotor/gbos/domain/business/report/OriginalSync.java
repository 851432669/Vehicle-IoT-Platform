package com.wisdommotor.gbos.domain.business.report;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Request and response values shared across the original-history synchronization boundary. */
public final class OriginalSync {
    private OriginalSync() {}

    public record Receipt(int rows, int addedDays, int existingDays) {}
    public record ReportDay(String kind, LocalDate date, long rows) {}
    public record LinkedVehicle(
            String vehicleId, String plateNo, String externalId, String orgPath, String terminalNo, String sourcePlateNo) {}
    public record SourceVehicle(long externalId, String plateNo, String terminalNo, String ownCode, List<List<String>> groupPaths) {}
    public record VehicleImport(List<LinkedVehicle> vehicles, int addedVehicles, int linkedReportRows) {}
    public record SignalMinuteBlock(String systemName, long minuteEpoch, String secondIndexB64, String payloadB64, int rowCount) {}
    public record SignalCoverageDay(
            String vehicleId, String plateNo, LocalDate date, List<String> syncedSystems, long rows, long minutes,
            Map<String, Integer> confirmedSystems) {}
}
