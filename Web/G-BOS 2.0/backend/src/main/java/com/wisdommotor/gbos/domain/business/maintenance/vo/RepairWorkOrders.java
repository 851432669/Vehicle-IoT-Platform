package com.wisdommotor.gbos.domain.business.maintenance.vo;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class RepairWorkOrders {
    private RepairWorkOrders() {}

    public enum State { DISPATCHED, WAITING_REVIEW, CLOSED }

    public record Candidate(String alarmId, String vehicleId, String plate, String code,
                            Instant alarmAt, long repetitions, boolean simulated) {}

    public record Evidence(String alarmId, String vehicleId, String plate, String code, String subsystem,
                           Instant alarmAt, Instant from, Instant to, long repetitions, boolean simulated,
                           List<Map<String, Object>> samples) {}

    public record Order(String id, String alarmId, String vehicleId, String plate, String code, String subsystem,
                        Instant alarmAt, long repetitions, boolean simulated, int evidenceCount, String assigneeId,
                        String assignee, String openedBy, State state, long version, Instant openedAt,
                        Instant repairedAt, Instant closedAt) {}

    public record Activity(long version, String actor, String action, String note, Instant at) {}
    public record Detail(Order order, List<Activity> history, boolean inVehicleScope, boolean assignedToMe) {}
    public record OrderPage(List<Order> rows, boolean hasMore) {}
    public record Check(Instant repairedAt, Instant observedFrom, Instant observedTo, long recurrences,
                        int observedSamples, boolean canClose, List<String> recentAlarmIds) {}
    public record Grant(String account, String vehicleId, String plate) {}
}
