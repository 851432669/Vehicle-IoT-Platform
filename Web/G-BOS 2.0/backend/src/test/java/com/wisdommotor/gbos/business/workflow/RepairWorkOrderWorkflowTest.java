package com.wisdommotor.gbos.business.workflow;

import com.wisdommotor.gbos.domain.business.maintenance.vo.RepairWorkOrders.State;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.mapper.business.maintenance.RepairWorkOrderMapper;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.maintenance.RepairWorkOrderService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@Tag("dev")
class RepairWorkOrderWorkflowTest {
    private static final RequestIdentity ADMIN = new RequestIdentity("a", 10L, 1L);
    private static final RequestIdentity DISPATCHER = new RequestIdentity("a", 10L, 11L);
    private static final RequestIdentity TECH = new RequestIdentity("a", 10L, 22L);
    private static final RequestIdentity REVIEWER = new RequestIdentity("a", 10L, 33L);
    private static final RequestIdentity OTHER = new RequestIdentity("b", 10L, 44L);
    private static final String ALARM = "alarm-2";
    private Instant now;
    private JdbcTemplate jdbc;
    private TransactionTemplate writes;
    private RepairWorkOrderService service;
    private List<Instant> signalTimes;

    @BeforeEach
    void prepare() {
        now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        var source = new DriverManagerDataSource("jdbc:h2:mem:repair-" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        writes = new TransactionTemplate(new DataSourceTransactionManager(source));
        jdbc = new JdbcTemplate(source);
        jdbc.execute("""
                CREATE TABLE sys_menu(menu_id BIGINT PRIMARY KEY,menu_name VARCHAR(50),parent_id BIGINT,
                 order_num INTEGER,path VARCHAR(60),menu_type CHAR(1),visible CHAR(1),status CHAR(1),perms VARCHAR(80),icon VARCHAR(20));
                CREATE TABLE sys_user(user_id BIGINT PRIMARY KEY,tenant_id VARCHAR(20),dept_id BIGINT,
                 user_name VARCHAR(30),status CHAR(1),del_flag CHAR(1));
                CREATE TABLE sys_role(role_id BIGINT PRIMARY KEY,tenant_id VARCHAR(20),status CHAR(1),del_flag CHAR(1));
                CREATE TABLE sys_user_role(user_id BIGINT,role_id BIGINT);
                CREATE TABLE sys_role_menu(role_id BIGINT,menu_id BIGINT);
                CREATE TABLE gb2_vehicle(id VARCHAR(64),tenant_id VARCHAR(20),dept_id BIGINT,plate_no VARCHAR(20));
                CREATE TABLE gb2_alarm(id VARCHAR(64) PRIMARY KEY,vehicle_id VARCHAR(64),
                 tenant_id VARCHAR(20),dept_id BIGINT,started_at DATETIME(3));
                CREATE TABLE gb2_alarm_detail(id VARCHAR(64) PRIMARY KEY,tenant_id VARCHAR(20),
                 dept_id BIGINT,fault_code VARCHAR(64),source VARCHAR(20));
                """);
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V025__repair_work_orders.sql")).execute(source);
        jdbc.execute("""
                INSERT INTO sys_user VALUES(1,'a',10,'admin','0','0'),(11,'a',10,'dispatch','0','0'),
                 (22,'a',10,'tech','0','0'),(33,'a',10,'review','0','0'),(44,'b',10,'other','0','0');
                INSERT INTO sys_role VALUES(42,'a','0','0');
                INSERT INTO sys_user_role VALUES(22,42);
                INSERT INTO sys_role_menu VALUES(42,92000037),(42,92000039);
                INSERT INTO gb2_vehicle VALUES('vehicle-a','a',10,'试点车'),('vehicle-x','a',10,'其他车'),
                 ('vehicle-a','b',10,'另租户车辆');
                """);

        alarm("alarm-1", "vehicle-a", now.minusSeconds(5400), "INTEGRATION");
        alarm(ALARM, "vehicle-a", now.minusSeconds(3600), "INTEGRATION");
        alarm("simulated", "vehicle-a", now.minusSeconds(3530), "SIMULATION");
        alarm("outside-1", "vehicle-x", now.minusSeconds(4500), "INTEGRATION");
        alarm("outside-2", "vehicle-x", now.minusSeconds(3500), "INTEGRATION");

        var alarms = mock(AlarmEventService.class);
        when(alarms.detail(any(RequestIdentity.class), eq(ALARM))).thenAnswer(call -> {
            RequestIdentity caller = call.getArgument(0);
            if (!caller.tenantId().equals("a")) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "tenant");
            return Map.of("vehicleId", "vehicle-a", "车辆", "试点车", "原始故障码", "DTC-1",
                    "报警开始时间", now.minusSeconds(3600), "报警来源", "INTEGRATION");
        });
        signalTimes = new ArrayList<>(List.of(now.minusSeconds(3640), now.minusSeconds(3520)));
        var telemetry = mock(TelemetryService.class);
        when(telemetry.signals(any(RequestIdentity.class), eq("vehicleControlUnit"), any(BusinessQueryBo.class)))
                .thenAnswer(call -> {
                    BusinessQueryBo query = call.getArgument(2);
                    var window = QueryWindow.from(query.filters());
                    var rows = signalTimes.stream().filter(t -> !t.isBefore(window.from()) && t.isBefore(window.to()))
                            .map(t -> Map.<String, Object>of("数据时间", t, "source", "INTEGRATION", "车速", 2))
                            .toList();
                    return new BusinessPageVo(rows, rows.size(), 1, query.pageSize());
                });
        service = new RepairWorkOrderService(new RepairWorkOrderMapper(source), alarms, telemetry);
        writes.executeWithoutResult(tx -> {
            service.grant(ADMIN, "dispatch", "vehicle-a", true);
            service.grant(ADMIN, "review", "vehicle-a", true);
        });
    }

    @Test
    void dispatchRepairAndIndependentReviewAreAuditedAndMeasured() {
        var times = new LinkedHashMap<String, Long>();
        var candidates = timed(times, "candidate", () -> service.candidates(DISPATCHER, false));
        assertEquals(List.of(ALARM), candidates.stream().map(candidate -> candidate.alarmId()).toList());
        assertEquals(2, candidates.getFirst().repetitions());
        assertTrue(service.candidates(OTHER, true).isEmpty());
        var evidence = timed(times, "alarmEvidence",
                () -> service.evidence(DISPATCHER, false, ALARM, "vehicleControlUnit"));
        assertEquals(2, evidence.samples().size());
        assertThrows(BusinessFault.class, () -> dispatch("tech", false));
        assertThrows(BusinessFault.class, () -> dispatch("review", true));

        var opened = timed(times, "dispatch", () -> dispatch("tech", true));
        String id = opened.order().id();
        assertEquals(State.DISPATCHED, opened.order().state());
        assertThrows(BusinessFault.class, () -> dispatch("tech", true));
        assertEquals(id, service.list(TECH, false, "", 1).rows().getFirst().id());
        assertThrows(BusinessFault.class, () -> service.detail(OTHER, true, id));
        assertThrows(BusinessFault.class, () -> writes.execute(tx ->
                service.recordRepair(DISPATCHER, false, id, 0, "其他人不能填写维修结果")));

        var repaired = timed(times, "repair", () -> writes.execute(tx ->
                service.recordRepair(TECH, false, id, 0, "完成接插件复查")));
        assertEquals(State.WAITING_REVIEW, repaired.order().state());
        assertThrows(BusinessFault.class, () -> service.reviewEvidence(TECH, true, id));
        assertThrows(BusinessFault.class, () -> writes.execute(tx ->
                service.review(REVIEWER, false, id, 0, true, "过期版本")));
        assertFalse(service.reviewEvidence(REVIEWER, false, id).canClose());

        jdbc.update("UPDATE gb2_repair_work_order SET repaired_at=? WHERE id=?", Timestamp.from(now.minusSeconds(1500)), id);
        signalTimes.add(now.minusSeconds(240));
        signalTimes.add(now.minusSeconds(180));
        var check = timed(times, "reviewEvidence", () -> service.reviewEvidence(REVIEWER, false, id));
        assertTrue(check.canClose());
        assertEquals(2, check.observedSamples());
        var closed = timed(times, "close", () -> writes.execute(tx ->
                service.review(REVIEWER, false, id, 1, true, "核对完成")));
        assertEquals(State.CLOSED, closed.order().state());
        assertEquals(List.of("CLOSED", "REPAIR_RECORDED", "DISPATCHED"),
                closed.history().stream().map(item -> item.action()).toList());
        System.out.println("repair-workflow fixture latency (ms): " + times);
    }

    @Test
    void assigneeNeedsReadAndRepairPermissions() {
        jdbc.update("DELETE FROM sys_role_menu WHERE role_id=42 AND menu_id=92000037");
        assertThrows(BusinessFault.class, () -> dispatch("tech", true));
    }

    @Test
    void recurrencePreventsClosingAndRetainsTheRepairOnReturn() {
        String id = dispatch("tech", true).order().id();
        writes.execute(tx -> service.recordRepair(TECH, false, id, 0, "维修尝试"));
        jdbc.update("UPDATE gb2_repair_work_order SET repaired_at=? WHERE id=?", Timestamp.from(now.minusSeconds(1500)), id);
        alarm("recurrence", "vehicle-a", now.minusSeconds(200), "INTEGRATION");
        signalTimes.add(now.minusSeconds(240));
        signalTimes.add(now.minusSeconds(180));
        var check = service.reviewEvidence(REVIEWER, false, id);
        assertEquals(List.of("recurrence"), check.recentAlarmIds());
        assertFalse(check.canClose());
        assertThrows(BusinessFault.class, () -> writes.execute(tx ->
                service.review(REVIEWER, false, id, 1, true, "不能关闭")));
        var returned = writes.execute(tx -> service.review(REVIEWER, false, id, 1, false, "同码复发"));
        assertEquals(State.DISPATCHED, returned.order().state());
        assertNull(returned.order().repairedAt());
        assertEquals("REPAIR_RECORDED", returned.history().get(1).action());
        writes.execute(tx -> service.grant(ADMIN, "review", "vehicle-a", false));
        assertThrows(BusinessFault.class, () -> service.detail(REVIEWER, false, id));
    }

    private com.wisdommotor.gbos.domain.business.maintenance.vo.RepairWorkOrders.Detail dispatch(String who, boolean reviewed) {
        return writes.execute(tx -> service.dispatch(DISPATCHER, false, ALARM, "vehicleControlUnit", who, "核对机务证据", reviewed));
    }

    private void alarm(String id, String vehicle, Instant at, String source) {
        jdbc.update("INSERT INTO gb2_alarm VALUES (?,?,'a',10,?)", id, vehicle, Timestamp.from(at));
        jdbc.update("INSERT INTO gb2_alarm_detail VALUES (?,'a',10,'DTC-1',?)", id, source);
    }

    private static <T> T timed(Map<String, Long> times, String step, Supplier<T> operation) {
        long start = System.nanoTime();
        T result = operation.get();
        times.put(step, (System.nanoTime() - start) / 1_000_000);
        return result;
    }
}
