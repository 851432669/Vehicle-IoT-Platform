package com.wisdommotor.gbos.business.workflow;

import com.wisdommotor.gbos.domain.business.alarm.Alarm;
import com.wisdommotor.gbos.domain.business.alarm.bo.AlarmEventBo;
import com.wisdommotor.gbos.domain.business.alarm.bo.HandleAlarmBo;
import com.wisdommotor.gbos.domain.business.command.bo.CommandReceiptBo;
import com.wisdommotor.gbos.domain.business.command.bo.QueueCommandBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.BindTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.UpdateTerminalBo;
import com.wisdommotor.gbos.domain.business.monitoring.bo.UserHabitBo;
import com.wisdommotor.gbos.domain.business.protocol.bo.CanFrameBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetrySample;
import com.wisdommotor.gbos.domain.business.telemetry.TelemetryTotals;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.mapper.business.monitoring.MonitoringMapper;
import com.wisdommotor.gbos.service.business.accounts.AccountApplicationService;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.alarm.AlarmService;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.command.CommandService;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.flash.FirmwareLibraryService;
import com.wisdommotor.gbos.service.business.flash.FlashRecordService;
import com.wisdommotor.gbos.service.business.geofence.FenceService;
import com.wisdommotor.gbos.service.business.maintenance.MaintenanceService;
import com.wisdommotor.gbos.service.business.media.MediaService;
import com.wisdommotor.gbos.service.business.monitoring.MonitoringService;
import com.wisdommotor.gbos.service.business.protocol.ProtocolRegistryService;
import com.wisdommotor.gbos.service.business.report.ReportService;
import com.wisdommotor.gbos.service.business.rule.RuleManagementService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.support.SupportTicketService;
import com.wisdommotor.gbos.service.business.telemetry.SignalService;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.ObjectMapper;

import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mybatis.spring.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

import javax.sql.DataSource;

/** 使用实际交付迁移验证业务闭环、原子回滚、租户隔离及多消费者竞争。 */
@Tag("dev")
@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes = BusinessWorkflowTest.Config.class)
public class BusinessWorkflowTest {
    @Configuration
    @EnableTransactionManagement
    @ComponentScan(basePackages = {"com.wisdommotor.gbos.service.business", "com.wisdommotor.gbos.mapper.business"},
            excludeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE,
                    classes = {AccountApplicationService.class, FlashRecordService.class,
                            FirmwareLibraryService.class, SupportTicketService.class}))
    static class Config {
        /** 独立H2仅用于回归，不使用任何已运行的数据库。 */
        @Bean
        DataSource dataSource() {
            return new DriverManagerDataSource(
                    "jdbc:h2:mem:workflow;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
                    "sa",
                    "");
        }

        @Bean
        JdbcTemplate jdbcTemplate(DataSource source) {
            return new JdbcTemplate(source);
        }

        @Bean
        NamedParameterJdbcTemplate namedJdbcTemplate(JdbcTemplate jdbc) {
            return new NamedParameterJdbcTemplate(jdbc);
        }

        /** 启用真实事务代理，失败的批量操作必须回滚。 */
        @Bean
        DataSourceTransactionManager transactionManager(DataSource source) {
            return new DataSourceTransactionManager(source);
        }

        /** 日期与JSON编码和应用一样注册标准模块。 */
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper().findAndRegisterModules();
        }

        /** 旧资产和报警使用真实MyBatis接口，不替换成内存Mock。 */
        @Bean
        SqlSessionTemplate sessions(DataSource source) throws Exception {
            var factory = new SqlSessionFactoryBean();
            factory.setDataSource(source);
            var config = new org.apache.ibatis.session.Configuration();
            config.setMapUnderscoreToCamelCase(true);
            factory.setConfiguration(config);
            var sessions = factory.getObject();
            sessions.getConfiguration().addMapper(FleetMapper.class);
            sessions.getConfiguration().addMapper(AlarmMapper.class);
            return new SqlSessionTemplate(sessions);
        }

        /** 将旧资产Mapper加入事务测试容器。 */
        @Bean
        FleetMapper fleetMapper(SqlSessionTemplate sessions) {
            return sessions.getMapper(FleetMapper.class);
        }

        /** 将旧报警Mapper加入事务测试容器。 */
        @Bean
        AlarmMapper alarmMapper(SqlSessionTemplate sessions) {
            return sessions.getMapper(AlarmMapper.class);
        }
    }

    @Autowired DataSource source;
    @Autowired AssetManagementService assets;
    @Autowired MaintenanceService maintenance;
    @Autowired RuleManagementService rules;
    @Autowired ProtocolRegistryService protocols;
    @Autowired TelemetryService telemetry;
    @Autowired ReportService reports;
    @Autowired CommandService commands;
    @Autowired FenceService fences;
    @Autowired MediaService media;
    @Autowired AlarmEventService events;
    @Autowired AlarmService alarm;
    @Autowired FleetService fleet;
    @Autowired FleetMapper fleetMapper;
    @Autowired SignalService signals;
    private final RequestIdentity a = new RequestIdentity("a", 1L, 11L),
            b = new RequestIdentity("b", 1L, 22L);
    private static final Instant START = Instant.parse("2026-10-28T00:00:00Z");

    /** 每个用例从实际V001至V011迁移重建，不让内存状态掩盖迁移缺失。 */
    @BeforeEach
    void prepare() {
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("DROP ALL OBJECTS");
        jdbc.execute(
                "CREATE ALIAS JSON_EXTRACT FOR"
                        + " 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonExtract'");
        jdbc.execute(
                "CREATE ALIAS JSON_UNQUOTE FOR"
                        + " 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonUnquote'");
        jdbc.execute(
                "CREATE ALIAS JSON_QUOTE FOR 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonQuote'");
        jdbc.execute(
                "CREATE ALIAS JSON_CONTAINS FOR"
                        + " 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonContains'");
        String[] names = {
            "V001__alarm",
            "V002__fleet",
            "V003__vehicle_audit",
            "V004__terminal_audit",
            "V005__query_indexes",
            "V006__business_records",
            "V007__telemetry",
            "V008__operation_log",
            "V009__alarm_detail",
            "V010__command_outbox",
            "V011__media",
            "V013__signal_facts",
            "V014__rule_runtime",
            "V016__user_habits",
            "V018__can_reception",
            "V019__vehicle_location_snapshot", "V030__vehicle_organizations", "V031__vehicle_organization_membership", "V032__vehicle_organization_sibling_names"
        };
        var files =
                Arrays.stream(names)
                        .map(name -> new ClassPathResource("db/migration/" + name + ".sql"))
                        .toArray(ClassPathResource[]::new);
        jdbc.execute(
                "CREATE TABLE sys_dept(tenant_id varchar(20),dept_id bigint,dept_name"
                        + " varchar(64),del_flag varchar(1),parent_id bigint default 0)");
        new ResourceDatabasePopulator(files).execute(source);
        jdbc.update("INSERT INTO sys_dept(tenant_id,dept_id,dept_name,del_flag) VALUES('a',1,'测试组织A','0'),('b',1,'测试组织B','0')");
    }

    /** 个人配置跨用户和租户隔离，重新读取保留用户保存的刷新间隔。 */
    @Test
    void habitsRemainPersonal() {
        var monitor =
                new MonitoringService(null, null, new MonitoringMapper(source), null, null, null, new com.wisdommotor.gbos.config.business.TelemetryReceptionProperties());
        monitor.habit(a, new UserHabitBo(15, 120, "自编号", "百度地图"));
        assertEquals(15, monitor.habit(a).get("positionRefresh"));
        assertEquals(
                30,
                monitor.habit(new RequestIdentity(a.tenantId(), a.deptId(), 99L))
                        .get("positionRefresh"));
        assertEquals(30, monitor.habit(b).get("positionRefresh"));
        monitor.habit(a, new UserHabitBo(60, 180, "车牌号", "谷歌地图"));
        assertEquals(60, monitor.habit(a).get("positionRefresh"));
    }

    /** 报警等级在新事件发生时应用组织配置，历史事件保持原快照。 */
    @Test
    void alarmPolicyChangesOnlyNewEvents() {
        String vehicle =
                String.valueOf(
                        assets.vehicle(a, null, change(Map.of("车牌号", "策略测试", "能源类型", "纯电动")))
                                .get("_id"));
        var policy =
                rules.save(a, "alarm", "alarm", null, change(Map.of("报警项", "超速报警", "报警等级", "三级")));
        var at =
                LocalDate.now(ZoneId.of("Asia/Shanghai"))
                        .atStartOfDay(ZoneId.of("Asia/Shanghai"))
                        .toInstant()
                        .plusSeconds(60);
        var input =
                new AlarmEventBo(
                        "policy-event",
                        vehicle,
                        at,
                        null,
                        "超速报警",
                        0,
                        90,
                        "模拟",
                        "SIMULATION",
                        "",
                        "");
        String id = events.ingest(a, input);
        assertEquals(
                3,
                events.query(a, new BusinessQueryBo(1, 20, Map.of()))
                        .rows()
                        .getFirst()
                        .get("报警等级"));
        rules.save(
                a,
                "alarm",
                "alarm",
                String.valueOf(policy.get("_id")),
                new RecordChangeBo(0, Map.of("报警项", "超速报警", "报警等级", "一级")));
        assertEquals(id, events.ingest(a, input));
        assertEquals(
                3,
                events.query(a, new BusinessQueryBo(1, 20, Map.of()))
                        .rows()
                        .getFirst()
                        .get("报警等级"));
    }

    /** 可选VIN允许多辆空VIN车辆，扩展字段与核心档案一致，编辑冲突不能覆盖。 */
    @Test
    void assetProfileAndOptionalVin() {
        var one =
                assets.vehicle(
                        a,
                        null,
                        change(Map.of("车牌号", "沪A1", "VIN码", "", "能源类型", "纯电动", "车型", "测试车型")));
        var two = assets.vehicle(a, null, change(Map.of("车牌号", "沪A2", "VIN码", "", "能源类型", "纯电动")));
        assertNotEquals(one.get("_id"), two.get("_id"));
        assertNull(fleet.detail(a, String.valueOf(one.get("_id"))).vin());
        String id = String.valueOf(one.get("_id"));
        var changed = assets.vehicle(a, id, change(Map.of("车牌号", "沪A3", "能源类型", "纯电动")));
        assertEquals(1L, changed.get("_version"));
        assertEquals("沪A3", fleet.detail(a, id).plateNo());
        assertThrows(
                BusinessFault.class,
                () -> assets.vehicle(a, id, change(Map.of("车牌号", "沪A4", "能源类型", "纯电动"))));
        assertThrows(BusinessFault.class, () -> assets.detail(b, "vehicles", id));
    }

    /** 无效终端子表导致整个车辆新增回滚，不留下半份档案。 */
    @Test
    void assetBindingFailureRollsBack() {
        assertThrows(
                BusinessFault.class,
                () ->
                        assets.vehicle(
                                a,
                                null,
                                change(
                                        Map.of(
                                                "车牌号",
                                                "FAIL",
                                                "_terminals",
                                                "[{\"终端号\":\"missing\"}]"))));
        assertEquals(0, fleet.search(a, 1, 20, "", "").total());
    }

    /** 员工文件重复工号令整批导入和已处理行回滚。 */
    @Test
    void employeeImportIsAtomic() {
        var row = change(Map.of("员工姓名", "测试员工", "工号", "EMP-1"));
        assertThrows(
                RuntimeException.class, () -> assets.importRows(a, "employees", List.of(row, row)));
        assertEquals(0, assets.query(a, "employees", query()).total());
    }

    /** 保险总费用重新计算，不接受客户端伪造的合计；反向日期直接拒绝。 */
    @Test
    void policyTotalsAndDates() {
        String vehicle = vehicle();
        var values =
                new LinkedHashMap<String, Object>(
                        Map.of(
                                "vehicleId",
                                vehicle,
                                "生效日期",
                                "2026-10-28",
                                "到期日期",
                                "2027-01-01",
                                "保险公司",
                                "测试保险",
                                "保险类型",
                                "商业险",
                                "保单详情",
                                "[{\"name\":\"第三者\",\"amount\":\"10000\",\"fee\":\"99.50\"}]",
                                "保险费合计",
                                99999));
        var saved = maintenance.save(a, "insurance", null, change(values));
        assertEquals(new BigDecimal("99.50"), saved.get("保险费合计"));
        values.put("到期日期", "2025-01-01");
        assertThrows(
                BusinessFault.class, () -> maintenance.save(a, "insurance", null, change(values)));
        assertEquals(
                1,
                maintenance
                        .query(
                                a,
                                "insurance",
                                new BusinessQueryBo(
                                        1,
                                        20,
                                        Map.of("生效日期:from", "2026-10-28", "生效日期:to", "2026-10-28")))
                        .total());
    }

    /** 不同币种不能简单相加，失败后无费用记录落库。 */
    @Test
    void maintenanceRejectsMixedCurrency() {
        assertThrows(
                BusinessFault.class,
                () ->
                        maintenance.save(
                                a,
                                "maintain",
                                null,
                                change(
                                        Map.of(
                                                "vehicleId",
                                                vehicle(),
                                                "维保日期",
                                                "2026-10-28",
                                                "维保类型",
                                                "维修",
                                                "配件费",
                                                10,
                                                "配件费单位",
                                                "元",
                                                "工时费",
                                                20,
                                                "工时费单位",
                                                "美元"))));
        assertEquals(0, maintenance.query(a, "maintain", query()).total());
    }

    /** 实际遥测乱序写入后按时间回放，重复事件不会被重复计入。 */
    @Test
    void fleetSubsystemReportSamplesSelectedVehiclesAndCountsChangesPerVehicle() {
        var selected = new ArrayList<String>();
        for (int i = 0; i < 9; i++) {
            selected.add(String.valueOf(assets.vehicle(a, null,
                    change(Map.of("车牌号", "报告测试-" + i, "能源类型", "纯电动"))).get("_id")));
        }
        String other = String.valueOf(assets.vehicle(a, null,
                change(Map.of("车牌号", "报告范围外", "能源类型", "纯电动"))).get("_id"));
        Instant start = Instant.parse("2026-11-11T00:00:00Z");
        var db = new JdbcTemplate(source);
        insertReportSignal(db, selected.get(0), start.plusSeconds(1), "该值不会入样", 2);
        insertReportSignal(db, selected.get(0), start.plusSeconds(2), "停止", 0);
        insertReportSignal(db, selected.get(1), start.plusSeconds(3), "运行", 1);
        insertReportSignal(db, selected.get(0), start.plusSeconds(100), "运行", 1);
        insertReportSignal(db, selected.get(1), start.plusSeconds(101), "运行", 1);
        for (int i = 2; i < 8; i++) insertReportSignal(db, selected.get(i), start.plusSeconds(4), "停止", 0);
        for (int i = 0; i < 201; i++) insertReportSignal(db, other, start.plusSeconds(1000 + i), "范围外", 3);
        insertReportSignal(db, selected.get(8), start.plusSeconds(1800), "窗口结束", 3);

        var profile = reports.vehicleProfile(a, new BusinessQueryBo(1, 20, Map.of(
                "vehicleIds", String.join(",", selected), "subsystem", "vehicleControlUnit",
                "from", start.toString(), "to", start.plusSeconds(1800).toString())));
        var analysis = (Map<?, ?>) profile.get("subsystemAnalysis");
        assertEquals(9, analysis.get("targetVehicleCount"));
        assertEquals(8, analysis.get("sampledVehicleCount"));
        assertEquals(10, analysis.get("sampleCount"));

        var textState = (Map<?, ?>) ((List<?>) analysis.get("stateSignals")).getFirst();
        assertEquals("状态", textState.get("field"));
        assertEquals(2, textState.get("distinctCount"));
        assertEquals(1, textState.get("transitions"));
        var numericState = (Map<?, ?>) ((List<?>) analysis.get("numericSignals")).getFirst();
        assertEquals("档位", numericState.get("field"));
        assertEquals(2, numericState.get("distinctCount"));
        assertEquals(1, numericState.get("transitions"));
        assertEquals(List.of(Map.of("value", "0", "count", 7L), Map.of("value", "1", "count", 3L)),
                numericState.get("topValues"));
    }

    private void insertReportSignal(JdbcTemplate db, String vehicle,
                                    Instant at, String state, int gear) {
        db.update("""
                INSERT INTO gb2_signal_fact(tenant_id,dept_id,vehicle_id,event_key,system_name,recorded_at,source,values_json)
                VALUES (?,?,?,?, 'vehicleControlUnit',?, 'SIMULATION',?)
                """, a.tenantId(), a.deptId(), vehicle, "report-" + at.getEpochSecond(),
                java.sql.Timestamp.from(at), "{\"状态\":\"" + state + "\",\"档位\":" + gear + "}");
    }

    @Test
    void telemetryReplayAndReports() {
        String vehicle = vehicle();
        TelemetrySampleBo first = sample(vehicle, "one", 0, 0),
                second = sample(vehicle, "two", 60, 2),
                third = sample(vehicle, "three", 120, 4);
        assertEquals(3, telemetry.ingest(a, List.of(third, first, second)));
        assertEquals(0, telemetry.ingest(a, List.of(first)));
        var query = query(Map.of("vehicleId", vehicle));
        var replay = telemetry.playback(a, query);
        assertEquals(3, ((List<?>) replay.get("points")).size());
        var row = reports.query(a, "energy", query).rows().getFirst();
        assertEquals(new BigDecimal("4.0000"), row.get("总能耗(kWh)"));
        assertEquals(new BigDecimal("4.0000"), row.get("行驶里程(km)"));
        assertEquals(new BigDecimal("100.0000"), row.get("百公里能耗(kWh/100km)"));
        assertThrows(BusinessFault.class, () -> telemetry.playback(b, query));
    }

    @Test
    void overviewTrendIncludesMileageBeyondTwoThousandKilometres() {
        String vehicle = vehicle();
        var first = sample(vehicle, "long-trip-start", 0, 4000);
        var last = sample(vehicle, "long-trip-end", 15 * 3600, 6100);
        assertEquals(2, telemetry.ingest(a, List.of(first, last)));

        var result = reports.query(a, "mileage-trend", query(Map.of("vehicleId", vehicle)));

        assertEquals(0, new BigDecimal("2100").compareTo((BigDecimal) result.summary().get("mileage")));
    }

    /** 长时间失联和计数器复位不会生成负里程或跨缺口运行时长。 */
    @Test
    void telemetryGapsAndReset() {
        var one = toSample(sample("v", "a", 0, 20));
        var two = toSample(sample("v", "b", 3600, 1));
        var totals = TelemetryTotals.calculate(List.of(two, one));
        assertEquals(0, totals.drivingMinutes);
        assertEquals(BigDecimal.ZERO, totals.consumed);
    }

    /** 报警重传幂等，恢复后仍保留人工处理状态和审计。 */
    @Test
    void alarmEventRecovery() {
        String vehicle = vehicle();
        String id =
                events.ingest(
                        a,
                        new AlarmEventBo(
                                "E1",
                                vehicle,
                                START,
                                null,
                                "超速报警",
                                2,
                                90,
                                "测试",
                                "SIMULATION",
                                "中",
                                null));
        assertEquals(
                id,
                events.ingest(
                        a,
                        new AlarmEventBo(
                                "E1",
                                vehicle,
                                START,
                                START.plusSeconds(60),
                                "超速报警",
                                2,
                                90,
                                "测试",
                                "SIMULATION",
                                "中",
                                null)));
        assertEquals(1, events.query(a, query()).total());
        assertEquals("RECOVERED", alarm.detail(a, id).eventState());
    }

    /** 协议解析字段越界拒绝，版本被规则引用时不能直接删除。 */
    @Test
    void protocolRulesAndReference() {
        var parent =
                protocols.save(
                        a,
                        "version",
                        null,
                        change(Map.of("协议名称", "TEST", "协议版本", "V1", "协议类型", "DBC")));
        var values =
                new LinkedHashMap<String, Object>(
                        Map.of(
                                "子系统", "整车控制器", "协议名称", "TEST", "协议版本", "V1", "CAN ID", "0x123",
                                "Signal", "speed", "起始位", 60, "位长", 16, "分辨率", 1, "偏移量", 0));
        assertThrows(
                BusinessFault.class, () -> protocols.save(a, "resolution", null, change(values)));
        values.put("起始位", 0);
        protocols.save(a, "resolution", null, change(values));
        assertThrows(
                BusinessFault.class,
                () -> protocols.delete(a, "version", String.valueOf(parent.get("_id")), 0));
    }

    /** 持久化指令只排队，重复确认不重复创建，回执不可跳过发送阶段。 */
    @Test
    void commandIdempotencyAndReceipt() {
        String vehicle = boundVehicle();
        var input = new QueueCommandBo("REQ1", List.of(vehicle), "READ_VERSION", Map.of());
        String id = String.valueOf(commands.queue(a, input).getFirst().get("_id"));
        assertEquals(id, commands.queue(a, input).getFirst().get("_id"));
        var claimed = commands.claim(a, 1).getFirst();
        String token = String.valueOf(claimed.get("leaseToken"));
        assertThrows(
                BusinessFault.class,
                () ->
                        commands.receipt(
                                a, id, new CommandReceiptBo(token, 1, "SUCCEEDED", "不能直接成功")));
        commands.receipt(a, id, new CommandReceiptBo(token, 1, "SENT", "网关已发送"));
        commands.receipt(a, id, new CommandReceiptBo(token, 2, "ACKNOWLEDGED", "设备ACK"));
        var completed =
                commands.receipt(a, id, new CommandReceiptBo(token, 3, "SUCCEEDED", "设备执行完成"));
        assertEquals("SUCCEEDED", completed.get("结果"));
        assertEquals(
                "SUCCEEDED",
                commands.receipt(a, id, new CommandReceiptBo(token, 4, "ACKNOWLEDGED", "迟到ACK"))
                        .get("结果"));
    }

    /** 两个工作者并发领取时，同一命令最多交给一个消费者。 */
    @Test
    void commandConcurrentClaim() throws Exception {
        String vehicle = boundVehicle();
        commands.queue(a, new QueueCommandBo("R1", List.of(vehicle), "READ_VERSION", Map.of()));
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            Callable<Integer> work =
                    () -> {
                        start.await();
                        return commands.claim(a, 1).size();
                    };
            var one = pool.submit(work);
            var two = pool.submit(work);
            start.countDown();
            assertEquals(1, one.get(10, TimeUnit.SECONDS) + two.get(10, TimeUnit.SECONDS));
        }
    }

    /** 媒体列表和内容都遵守租户范围，上传的字节与下载完全一致。 */
    @Test
    void mediaRoundTripAndIsolation() {
        byte[] content =
                "standardized CAN sample".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        var saved =
                media.upload(
                        a,
                        vehicle(),
                        "CAN",
                        "../sample.bin",
                        "application/octet-stream",
                        START,
                        content,
                        Map.of());
        String id = String.valueOf(saved.get("_id"));
        assertArrayEquals(content, media.content(a, id).bytes());
        assertEquals("sample.bin", media.content(a, id).fileName());
        assertThrows(BusinessFault.class, () -> media.content(b, id));
    }

    /** 四种几何命中均有确定语义，坐标系混用必须被拒绝。 */
    @Test
    void fenceGeometryAndCoordinates() {
        var points = List.of(Map.of("x", 0, "y", 0), Map.of("x", 10, "y", 10));
        var saved =
                fences.save(
                        a,
                        null,
                        change(
                                Map.of(
                                        "name",
                                        "测试区域",
                                        "kind",
                                        "矩形",
                                        "points",
                                        points,
                                        "coordinateSystem",
                                        "SCREEN",
                                        "limit",
                                        80,
                                        "duration",
                                        30)));
        String id = String.valueOf(saved.get("_id"));
        assertTrue(fences.contains(a, id, 5, 5, "SCREEN", LocalDate.now()));
        assertFalse(fences.contains(a, id, 50, 50, "SCREEN", LocalDate.now()));
        assertThrows(
                BusinessFault.class, () -> fences.contains(a, id, 5, 5, "WGS84", LocalDate.now()));
    }

    /** 已分配超速规则跨批次只触发一次，恢复保留未处理状态，重复遥测无重复事件。 */
    @Test
    void platformRuleProducesAndRecoversAlarm() {
        String vehicle = vehicle();
        rules.save(
                a,
                "platform",
                "超速",
                null,
                change(
                        Map.of(
                                "策略名称",
                                "测试限速",
                                "报警限速值(km/h)",
                                30,
                                "持续时长(秒)",
                                60,
                                "状态",
                                "有效",
                                "vehicleIds",
                                List.of(vehicle))));
        var first = sample(vehicle, "R1", 0, 0);
        var second = sample(vehicle, "R2", 60, 1);
        telemetry.ingest(a, List.of(second, first));
        var row = events.query(a, query(Map.of("vehicleId", vehicle))).rows().getFirst();
        assertEquals("超速报警(平台)", row.get("报警类型"));
        var stopped =
                new TelemetrySampleBo(
                        "R3",
                        vehicle,
                        START.plusSeconds(120),
                        114.1,
                        22.3,
                        0,
                        80.0,
                        BigDecimal.TEN,
                        BigDecimal.TEN,
                        BigDecimal.ZERO,
                        false,
                        false,
                        null,
                        null,
                        true,
                        false,
                        "SIMULATION",
                        Map.of());
        telemetry.ingest(a, List.of(stopped));
        assertEquals(0, telemetry.ingest(a, List.of(stopped)));
        String id = String.valueOf(row.get("_id"));
        assertEquals("RECOVERED", alarm.detail(a, id).eventState());
        assertEquals(Alarm.Handling.UNPROCESSED, alarm.detail(a, id).handleState());
        assertEquals(1, events.query(a, query()).total());
    }

    /** CAN使用注册规则解码后写入可查询物理量，不依赖GPS点，也不泄露给其他租户。 */
    @Test
    void canFrameDecodeAndQuery() {
        String vehicle = vehicle();
        var version =
                protocols.save(
                        a,
                        "version",
                        null,
                        change(Map.of("协议名称", "CAN测试", "协议版本", "V1", "协议类型", "DBC")));
        var fields = new LinkedHashMap<String, Object>();
        fields.put("协议名称", "CAN测试");
        fields.put("协议版本", "V1");
        fields.put("子系统", "整车控制器");
        fields.put("CAN ID", "0x123");
        fields.put("Signal", "speed");
        fields.put("描述(中文)", "车速(km/h)");
        fields.put("起始位", 0);
        fields.put("位长", 16);
        fields.put("分辨率", "0.1");
        fields.put("偏移量", 0);
        protocols.save(a, "resolution", null, change(fields));
        var frame =
                new CanFrameBo(
                        "CAN-1",
                        vehicle,
                        String.valueOf(version.get("_id")),
                        START,
                        "0x123",
                        false,
                        "0001000000000000",
                        "SIMULATION");
        assertEquals(1, signals.ingest(a, List.of(frame)));
        assertEquals(0, signals.ingest(a, List.of(frame)));
        assertEquals(
                new BigDecimal("25.6"),
                signals.query(a, "vehicleControlUnit", query()).rows().getFirst().get("车速(km/h)"));
        assertEquals(0, signals.query(b, "vehicleControlUnit", query()).total());
    }

    /** 不同险种分别产生提醒，结果先汇总再分页，避免同车三类提醒覆盖或遗漏。 */
    @Test
    void reminderIncludesEveryPolicyAndPaginates() {
        String vehicle = vehicle();
        rules.save(
                a,
                "reminder",
                "reminder",
                vehicle,
                change(
                        Map.of(
                                "vehicleId",
                                vehicle,
                                "维保初始日期",
                                "2026-01-01",
                                "维保间隔天数",
                                365,
                                "维保间隔里程(km)",
                                0,
                                "保险提醒提前天数",
                                30)));
        for (String type : List.of("商业险", "交强险"))
            maintenance.save(
                    a,
                    "insurance",
                    null,
                    change(
                            Map.of(
                                    "vehicleId",
                                    vehicle,
                                    "生效日期",
                                    "2026-01-01",
                                    "到期日期",
                                    "2027-01-01",
                                    "保险公司",
                                    "测试保险",
                                    "保险类型",
                                    type)));
        var first = rules.reminders(a, new BusinessQueryBo(1, 1, Map.of()));
        var second = rules.reminders(a, new BusinessQueryBo(2, 1, Map.of()));
        assertEquals(3, first.total());
        assertEquals(1, first.rows().size());
        assertNotEquals(first.rows().getFirst().get("_id"), second.rows().getFirst().get("_id"));
    }

    /** 批次幂等键锁定完整车辆集合，相同键不能被改成另一个车辆的请求。 */
    @Test
    void commandBatchCannotChangeTargets() {
        String one = boundVehicle(), two = boundVehicle();
        commands.queue(a, new QueueCommandBo("BATCH", List.of(one), "READ_VERSION", Map.of()));
        assertThrows(
                BusinessFault.class,
                () ->
                        commands.queue(
                                a,
                                new QueueCommandBo(
                                        "BATCH", List.of(two), "READ_VERSION", Map.of())));
    }

    /** 下发确认后绑定或终端标识变化，领取阶段必须失败，不能误发给新目标。 */
    @Test
    void commandTargetChangesBeforeDispatch() {
        String vehicle = boundVehicle();
        commands.queue(a, new QueueCommandBo("TARGET", List.of(vehicle), "READ_VERSION", Map.of()));
        var terminal = fleet.searchTerminals(a, 1, 20, "", "").rows().getFirst();
        fleet.updateTerminal(a, terminal.id(), new UpdateTerminalBo(0L, "CHANGED", "DBC"));
        assertEquals(0, commands.claim(a, 10).size());
        assertEquals(
                "FAILED",
                commands.query(a, "", new BusinessQueryBo(1, 20, Map.of()))
                        .rows()
                        .getFirst()
                        .get("发送状态"));
    }

    /** 无终端的自动通知保留发送失败事实，不回滚原始报警，也不显示送达成功。 */
    @Test
    void notificationWithoutTerminalIsExplicitFailure() {
        var result =
                commands.queueNotification(
                        a,
                        new QueueCommandBo(
                                "NOTICE",
                                List.of(vehicle()),
                                "MESSAGE",
                                Map.of("content", "测试通知")));
        assertEquals("FAILED", result.getFirst().get("发送状态"));
        assertEquals("UNKNOWN", result.getFirst().get("结果"));
    }

    /** 人工与自动处置来源由服务端决定，筛选能区分两类真实处理。 */
    @Test
    void automaticHandlingFilter() {
        String id =
                events.ingest(
                        a,
                        new AlarmEventBo(
                                "AUTO",
                                vehicle(),
                                START,
                                null,
                                "测试报警",
                                1,
                                20,
                                "",
                                "SIMULATION",
                                "低",
                                null));
        alarm.handleAutomatic(a, id, new HandleAlarmBo(0L, Alarm.Handling.PROCESSING, "自动工作流认领"));
        assertEquals(1, events.query(a, query(Map.of("处理方式", "自动处理"))).total());
        assertEquals(0, events.query(a, query(Map.of("处理方式", "人工处理"))).total());
    }

    /** 生成本测试的独立车辆，不复用跨用例的静态资产。 */
    private String vehicle() {
        return String.valueOf(
                assets.vehicle(
                                a,
                                null,
                                change(
                                        Map.of(
                                                "车牌号",
                                                "测试车-" + UUID.randomUUID(),
                                                "VIN码",
                                                "",
                                                "能源类型",
                                                "纯电动")))
                        .get("_id"));
    }

    /** 精确标识解析按组织查询，终端必须与车辆存在有效绑定。 */
    @Test
    void resolvesOnlyExactAuthorizedVehicleIdentifiers() {
        String id = vehicle();
        String plate = fleet.detail(a, id).plateNo();
        String terminalNo = "EXACT-" + UUID.randomUUID();
        String terminal = fleet.createTerminal(a, new CreateTerminalBo(terminalNo, "DBC")).id();
        fleet.bind(a, new BindTerminalBo(id, terminal, START));
        assertEquals(id, fleetMapper.resolveIdentifier(a.tenantId(), a.deptId(),
                plate.toLowerCase(java.util.Locale.ROOT), START.plusSeconds(1)).getFirst().id());
        assertEquals(id, fleetMapper.resolveIdentifier(a.tenantId(), a.deptId(),
                terminalNo.toLowerCase(java.util.Locale.ROOT), START.plusSeconds(1)).getFirst().id());
        assertTrue(fleetMapper.resolveIdentifier(a.tenantId(), a.deptId(), "exact-", START.plusSeconds(1)).isEmpty());
        assertTrue(fleetMapper.resolveIdentifier(b.tenantId(), b.deptId(), id, START.plusSeconds(1)).isEmpty());
    }

    /** 命令目标必须有实际生效的终端绑定。 */
    private String boundVehicle() {
        String vehicle = vehicle();
        String terminal =
                fleet.createTerminal(a, new CreateTerminalBo("TEST-" + UUID.randomUUID(), "DBC"))
                        .id();
        fleet.bind(a, new BindTerminalBo(vehicle, terminal, Instant.EPOCH));
        return vehicle;
    }

    /** 创建初始版本表单。 */
    private RecordChangeBo change(Map<String, Object> values) {
        return new RecordChangeBo(0, values);
    }

    /** 返回测试时间范围内第一页查询。 */
    private BusinessQueryBo query() {
        return query(Map.of());
    }

    /** 附加独立筛选值，统一采用半开UTC测试窗口。 */
    private BusinessQueryBo query(Map<String, String> input) {
        var filters = new HashMap<>(input);
        filters.put("from", START.toString());
        filters.put("to", START.plusSeconds(86400).toString());
        return new BusinessQueryBo(1, 20, filters);
    }

    /** 标准化合成点显式标注SIMULATION，累计量使用十进制。 */
    private TelemetrySampleBo sample(String vehicle, String event, int seconds, int counter) {
        return new TelemetrySampleBo(
                event,
                vehicle,
                START.plusSeconds(seconds),
                114.1,
                22.3,
                40,
                80.0,
                BigDecimal.valueOf(counter),
                BigDecimal.valueOf(counter),
                BigDecimal.ZERO,
                true,
                true,
                24.0,
                25.0,
                true,
                false,
                "SIMULATION",
                Map.of("gear", "D"));
    }

    /** 纯算法测试转换为相同领域事实结构。 */
    private TelemetrySample toSample(TelemetrySampleBo value) {
        return new TelemetrySample(
                value.eventKey(),
                value.vehicleId(),
                value.recordedAt(),
                value.longitude(),
                value.latitude(),
                value.speed(),
                value.soc(),
                value.mileage(),
                value.consumedKwh(),
                value.chargedKwh(),
                value.accOn(),
                value.acOn(),
                value.setTemperature(),
                value.cabinTemperature(),
                value.valid(),
                value.drift(),
                value.source(),
                value.signals());
    }

    /** H2测试适配MySQL JSON_EXTRACT，只实现本查询使用的顶层属性路径。 */
    public static String jsonExtract(String input, String path) throws java.io.IOException {
        if (input == null) return null;
        var json = new ObjectMapper();
        String key = json.readValue(path.substring(2), String.class);
        var document = json.readTree(input);
        if (document.isTextual()) document = json.readTree(document.asText());
        var value = document.get(key);
        return value == null ? null : json.writeValueAsString(value);
    }

    /** H2测试适配MySQL JSON_UNQUOTE，数字和布尔按数据库文本语义返回。 */
    public static String jsonUnquote(String input) throws java.io.IOException {
        if (input == null) return null;
        var value = new ObjectMapper().readTree(input);
        return value.isNull() ? null : value.isContainerNode() ? value.toString() : value.asText();
    }

    /** H2模拟MySQL JSON_QUOTE用于精确车辆分配。 */
    public static String jsonQuote(String value) throws java.io.IOException {
        return new ObjectMapper().writeValueAsString(value);
    }

    /** H2模拟数组包含语义，确保规则只命中明确分配的车辆。 */
    public static boolean jsonContains(String input, String value) throws java.io.IOException {
        if (input == null) return false;
        var json = new ObjectMapper();
        var candidate = json.readTree(value);
        for (var node : json.readTree(input)) if (node.equals(candidate)) return true;
        return false;
    }
    /** 图文体检报告聚合里程、速度分布、高频故障码与智能建议，且按租户严格隔离。 */
    @Test
    @SuppressWarnings("unchecked")
    void vehicleProfileReportAggregatesAndIsolatesTenants() {
        String vehicle = vehicle();
        telemetry.ingest(
                a,
                List.of(
                        new TelemetrySampleBo(
                                "vp-1",
                                vehicle,
                                START.plusSeconds(10),
                                118.1,
                                24.4,
                                45.0,
                                80.0,
                                BigDecimal.valueOf(10),
                                BigDecimal.valueOf(10),
                                BigDecimal.ZERO,
                                true,
                                false,
                                24.0,
                                24.0,
                                true,
                                false,
                                "SIMULATION",
                                Map.of()),
                        new TelemetrySampleBo(
                                "vp-2",
                                vehicle,
                                START.plusSeconds(70),
                                118.2,
                                24.5,
                                85.0,
                                78.0,
                                BigDecimal.valueOf(25),
                                BigDecimal.valueOf(12),
                                BigDecimal.ZERO,
                                true,
                                false,
                                24.0,
                                24.0,
                                true,
                                false,
                                "SIMULATION",
                                Map.of())));
        var profileAlarmId = events.ingest(
                a,
                new AlarmEventBo(
                        "vp-fault-1",
                        vehicle,
                        START.plusSeconds(30),
                        START.plusSeconds(90),
                        "驱动电机故障",
                        2,
                        85.0,
                        "驱动电机过温预警",
                        "SIMULATION",
                        "高",
                        "00044"));
        assertEquals(vehicle, events.detail(a, profileAlarmId).get("vehicleId"));
        assertThrows(BusinessFault.class, () -> events.detail(b, profileAlarmId));
        assertEquals(1, events.query(a, query(Map.of("vehicleId", vehicle, "faultCode", "00044"))).rows().size());
        assertTrue(events.query(a, query(Map.of("vehicleId", vehicle, "faultCode", "00045"))).rows().isEmpty());
        var repeats = query(Map.of("vehicleId", vehicle, "includeRepeatGroups", "true"));
        assertEquals(List.of(), events.query(a, repeats).summary().get("repeatGroups"));

        var profile = reports.vehicleProfile(a, query(Map.of("vehicleId", vehicle)));
        var summary = (Map<String, Object>) profile.get("summary");
        assertEquals(15.0, ((Number) summary.get("totalMileage")).doubleValue(), 0.01);
        assertEquals(85.0, ((Number) summary.get("maxSpeed")).doubleValue(), 0.01);
        assertEquals(1L, ((Number) summary.get("totalFaults")).longValue());
        var faultCodes = (List<Map<String, Object>>) profile.get("faultCodes");
        assertEquals(1, faultCodes.size());
        assertEquals("00044", faultCodes.getFirst().get("faultCode"));
        assertFalse(((List<?>) profile.get("highlights")).isEmpty());
        assertFalse(((List<?>) profile.get("suggestions")).isEmpty());
        assertEquals(24, ((List<?>) profile.get("hourlyProfile")).size());
        assertEquals(1, ((List<?>) profile.get("vehicleRanking")).size());
        var prediction = (Map<String, Object>) profile.get("prediction");
        assertEquals("insufficient", prediction.get("status"));
        assertEquals(0, ((List<?>) prediction.get("next7DaysMileage")).size());
        assertTrue(((Number) summary.get("healthScore")).intValue() > 0);

        String secondVehicle = vehicle();
        signals.normalized(
                a,
                List.of(
                        new TelemetrySampleBo(
                                "sig-v1-1",
                                vehicle,
                                START.plusSeconds(10),
                                118.1,
                                24.4,
                                45.0,
                                80.0,
                                BigDecimal.valueOf(10),
                                BigDecimal.ZERO,
                                BigDecimal.ZERO,
                                true,
                                false,
                                24.0,
                                24.0,
                                true,
                                false,
                                "SIMULATION",
                                Map.of("vehicleControlUnit", Map.of("电池电压(V)", 540.2, "DC/DC 状态", "工作"))),
                        new TelemetrySampleBo(
                                "sig-v1-2",
                                vehicle,
                                START.plusSeconds(70),
                                118.2,
                                24.5,
                                60.0,
                                78.0,
                                BigDecimal.valueOf(12),
                                BigDecimal.ZERO,
                                BigDecimal.ZERO,
                                true,
                                false,
                                24.0,
                                24.0,
                                true,
                                false,
                                "SIMULATION",
                                Map.of("vehicleControlUnit", Map.of("电池电压(V)", 536.8, "DC/DC 状态", "待机")))),
                false);
        var multiReport =
                reports.vehicleProfile(
                        a,
                        query(
                                Map.of(
                                        "vehicleIds",
                                        vehicle + "," + secondVehicle,
                                        "subsystem",
                                        "vehicleControlUnit",
                                        "signalField",
                                        "电池电压(V)")));
        assertEquals(2, ((Number) multiReport.get("vehicleCount")).intValue());
        var sub = (Map<String, Object>) multiReport.get("subsystemAnalysis");
        assertEquals("vehicleControlUnit", sub.get("system"));
        assertTrue(((Number) sub.get("sampleCount")).intValue() >= 2);
        var focused = (Map<String, Object>) sub.get("focusedSignal");
        assertEquals("电池电压(V)", focused.get("field"));

        var prepared = reports.profileShareFilters(a, Map.of("from", "2026-10-28", "to", "2026-10-28",
                "vehicleIds", vehicle, "subsystem", "vehicleControlUnit"));
        assertEquals(vehicle, prepared.get("vehicleIds"));
        assertEquals(vehicle, reports.sharedVehicleProfile(a, prepared).get("vehicleId"));
        assertThrows(BusinessFault.class, () -> reports.sharedVehicleProfile(b, prepared));
        assertThrows(BusinessFault.class, () -> reports.profileShareFilters(b, prepared));

        var isolated = reports.vehicleProfile(b, query(Map.of("vehicleId", vehicle)));
        assertEquals(0, ((Number) isolated.get("vehicleCount")).intValue());
        var isolatedSummary = (Map<String, Object>) isolated.get("summary");
        assertEquals(0L, ((Number) isolatedSummary.get("totalPoints")).longValue());
        events.ingest(a, new AlarmEventBo("vp-fault-2", vehicle, START.plusSeconds(120), START.plusSeconds(150),
                "驱动电机故障", 2, 0.0, "同码再次触发", "SIMULATION", "高", "00044"));
        var repeated = (List<Map<String, Object>>) events.query(a, repeats).summary().get("repeatGroups");
        assertEquals(1, repeated.size());
        assertEquals("00044", repeated.getFirst().get("faultCode"));
        assertEquals(2L, ((Number) repeated.getFirst().get("occurrences")).longValue());
        assertEquals(List.of(), events.query(b, repeats).summary().get("repeatGroups"));
    }
}
