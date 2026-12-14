package com.wisdommotor.gbos.business.workflow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.domain.business.report.OriginalSync;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.domain.business.telemetry.bo.TelemetrySampleBo;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmEventMapper;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmMapper;
import com.wisdommotor.gbos.mapper.business.asset.AssetReadMapper;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.TelemetryMapper;
import com.wisdommotor.gbos.service.business.alarm.AlarmEventService;
import com.wisdommotor.gbos.service.business.asset.AssetManagementService;
import com.wisdommotor.gbos.service.business.asset.VehicleOrganizationService;
import com.wisdommotor.gbos.service.business.monitoring.MonitoringService;
import com.wisdommotor.gbos.service.business.report.ReportService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.OriginalHistoryService;
import com.wisdommotor.gbos.service.business.telemetry.TelemetryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mybatis.spring.SqlSessionFactoryBean;
import org.mybatis.spring.SqlSessionTemplate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import javax.sql.DataSource;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.GZIPOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/** 验证缺失 GPS 定位及 V029 原历史数据 (如新加坡 5 辆实车) 在报表中的完整运行分析。 */
@Tag("dev")
@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes = ReportDecouplingWorkflowTest.Config.class)
class ReportDecouplingWorkflowTest {
    @Configuration
    @EnableTransactionManagement
    @ComponentScan(basePackages = {
            "com.wisdommotor.gbos.service.business.alarm",
            "com.wisdommotor.gbos.service.business.asset",
            "com.wisdommotor.gbos.service.business.command",
            "com.wisdommotor.gbos.service.business.document",
            "com.wisdommotor.gbos.service.business.fleet",
            "com.wisdommotor.gbos.service.business.geofence",
            "com.wisdommotor.gbos.service.business.maintenance",
            "com.wisdommotor.gbos.service.business.media",
            "com.wisdommotor.gbos.service.business.messaging",
            "com.wisdommotor.gbos.service.business.monitoring",
            "com.wisdommotor.gbos.service.business.protocol",
            "com.wisdommotor.gbos.service.business.report",
            "com.wisdommotor.gbos.service.business.rule",
            "com.wisdommotor.gbos.service.business.support",
            "com.wisdommotor.gbos.service.business.telemetry",
            "com.wisdommotor.gbos.mapper.business.alarm",
            "com.wisdommotor.gbos.mapper.business.asset",
            "com.wisdommotor.gbos.mapper.business.command",
            "com.wisdommotor.gbos.mapper.business.document",
            "com.wisdommotor.gbos.mapper.business.fleet",
            "com.wisdommotor.gbos.mapper.business.geofence",
            "com.wisdommotor.gbos.mapper.business.maintenance",
            "com.wisdommotor.gbos.mapper.business.media",
            "com.wisdommotor.gbos.mapper.business.messaging",
            "com.wisdommotor.gbos.mapper.business.monitoring",
            "com.wisdommotor.gbos.mapper.business.protocol",
            "com.wisdommotor.gbos.mapper.business.rule",
            "com.wisdommotor.gbos.mapper.business.support",
            "com.wisdommotor.gbos.mapper.business.telemetry"
    },
    excludeFilters = @ComponentScan.Filter(
            type = FilterType.REGEX,
            pattern = ".*SupportTicket.*"))
    static class Config {
        @Bean
        DataSource dataSource() {
            return new DriverManagerDataSource(
                    "jdbc:h2:mem:report_decoupling;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
                    "sa",
                    "");
        }

        @Bean
        DataSourceTransactionManager transactionManager(DataSource source) {
            return new DataSourceTransactionManager(source);
        }

        @Bean
        JdbcTemplate jdbcTemplate(DataSource source) {
            return new JdbcTemplate(source);
        }

        @Bean
        NamedParameterJdbcTemplate namedParameterJdbcTemplate(DataSource source) {
            return new NamedParameterJdbcTemplate(source);
        }

        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper().findAndRegisterModules();
        }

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

        @Bean
        FleetMapper fleetMapper(SqlSessionTemplate sessions) {
            return sessions.getMapper(FleetMapper.class);
        }

        @Bean
        AlarmMapper alarmMapper(SqlSessionTemplate sessions) {
            return sessions.getMapper(AlarmMapper.class);
        }
    }

    @Autowired DataSource source;
    @Autowired AssetManagementService assets;
    @Autowired VehicleOrganizationService vehicleOrganizations;
    @Autowired TelemetryService telemetry;
    @Autowired TelemetryMapper telemetryMapper;
    @Autowired ReportService reports;
    @Autowired FleetMapper fleetMapper;
    @Autowired com.wisdommotor.gbos.service.business.fleet.FleetService fleet;
    @Autowired AssetReadMapper assetReadMapper;
    @Autowired AlarmEventService events;
    @Autowired AlarmEventMapper alarmEventMapper;
    @Autowired MonitoringService monitoringService;
    @Autowired ObjectProvider<OriginalHistoryService> originalHistoryProvider;
    @Autowired com.wisdommotor.gbos.service.business.report.OriginalReportSyncService syncService;
    @Autowired com.wisdommotor.gbos.mapper.business.telemetry.OriginalHistoryMapper originalHistoryMapper;
    @Autowired ObjectProvider<FleetMapper> fleetMapperProvider;
    @Autowired com.wisdommotor.gbos.mapper.business.document.BusinessDocumentMapper documentMapper;
    @Autowired com.wisdommotor.gbos.service.business.document.BusinessDocuments businessDocuments;

    private final RequestIdentity a = new RequestIdentity("a", 1L, 11L);
    private static final Instant START = Instant.parse("2026-10-28T00:00:00Z");

    @BeforeEach
    void prepare() {
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("DROP ALL OBJECTS");
        jdbc.execute("CREATE ALIAS JSON_EXTRACT FOR 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonExtract'");
        jdbc.execute("CREATE ALIAS JSON_UNQUOTE FOR 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonUnquote'");
        jdbc.execute("CREATE ALIAS JSON_QUOTE FOR 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonQuote'");
        jdbc.execute("CREATE ALIAS JSON_CONTAINS FOR 'com.wisdommotor.gbos.business.workflow.BusinessWorkflowTest.jsonContains'");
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
                "V019__vehicle_location_snapshot",
                "V029__original_gbos_history", "V030__vehicle_organizations", "V031__vehicle_organization_membership",
                "V032__vehicle_organization_sibling_names", "V033__original_signal_cos_storage"
        };
        var files = Arrays.stream(names)
                .map(name -> new ClassPathResource("db/migration/" + name + ".sql"))
                .toArray(ClassPathResource[]::new);
        jdbc.execute("CREATE TABLE sys_dept(tenant_id varchar(20),dept_id bigint,parent_id bigint default 0,"
                + "ancestors varchar(200) default '0',dept_name varchar(64),dept_category varchar(100),order_num bigint default 0,"
                + "status varchar(1) default '0',del_flag varchar(1),create_by bigint,create_time timestamp)");
        new ResourceDatabasePopulator(files).execute(source);
        jdbc.update("INSERT INTO sys_dept(tenant_id,dept_id,dept_name,del_flag) VALUES('a',1,'测试组织A','0')");
    }

    private String createVehicle(String plate) {
        return String.valueOf(assets.vehicle(
                a, null, new RecordChangeBo(0L, Map.of("车牌号", plate, "能源类型", "纯电动"))).get("_id"));
    }

    @Test
    void vehicleCanMoveIntoSuborganizationAndRemainVisibleWithItsHistory() {
        var jdbc = new JdbcTemplate(source);
        jdbc.update("INSERT INTO gb2_vehicle_organization (tenant_id,dept_id,name) VALUES('a',1,'车辆总部'),('b',3,'其他企业')");
        String vehicle = createVehicle("转移测试车");
        createVehicle("同组另一辆");
        var day = java.time.LocalDate.of(2026, 11, 1);
        jdbc.update("INSERT INTO gb2_original_signal_minute(tenant_id,dept_id,vehicle_id,system_name,minute_epoch,second_index,payload) VALUES('a',1,?,'vehicleControlUnit',0,?,?)", vehicle, new byte[]{1}, new byte[]{2});
        jdbc.update("INSERT INTO gb2_original_daily_report VALUES('a',1,'energy',?,1,?,'{}')", day, vehicle);
        jdbc.update("INSERT INTO gb2_original_daily_report VALUES('a',1,'signal-sync',?,1,?,'{}')", day, vehicle);
        var viewer = new RequestIdentity("a", 9L, 12L);
        var otherTenant = new RequestIdentity("b", 3L, 13L);
        assertEquals(2, vehicleOrganizations.directory(viewer).vehicles().size());
        assertTrue(vehicleOrganizations.directory(otherTenant).vehicles().isEmpty());
        assertEquals("0", vehicleOrganizations.create(a, "独立车队", "0").parentId());
        var region = vehicleOrganizations.create(a, "华东", "1");
        var child = vehicleOrganizations.create(a, "上海", region.id());
        assertEquals(region.id(), child.parentId());
        var siblingNameInAnotherBranch = vehicleOrganizations.create(a, "上海", "1");
        assertNotEquals(child.id(), siblingNameInAnotherBranch.id());
        assertThrows(org.springframework.dao.DuplicateKeyException.class,
                () -> vehicleOrganizations.create(a, "上海", region.id()));
        assertEquals("0,1," + region.id(), jdbc.queryForObject("SELECT ancestors FROM sys_dept WHERE dept_id=?",
                String.class, Long.parseLong(child.id())));
        assertThrows(BusinessFault.class, () -> vehicleOrganizations.create(a, "跨企业车队", "3"));
        assertThrows(BusinessFault.class, () -> vehicleOrganizations.transfer(a, vehicle, "1", "3"));
        assertEquals(child.id(), vehicleOrganizations.transfer(a, vehicle, "1", child.id()).organizationId());
        assertEquals(child.id(), vehicleOrganizations.transfer(a, vehicle, "1", child.id()).organizationId());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM gb2_vehicle_organization_transfer", Integer.class));
        assertEquals("上海车队", vehicleOrganizations.rename(a, child.id(), "上海", "上海车队").name());
        assertEquals(region.id(), vehicleOrganizations.directory(viewer).organizations().stream()
                .filter(org -> child.id().equals(org.id())).findFirst().orElseThrow().parentId());
        var result = assets.query(viewer, "vehicles", new BusinessQueryBo(1, 20,
                Map.of("organizationIds", region.id() + "," + child.id())));
        assertEquals(1, result.total());
        assertEquals("上海车队", result.rows().getFirst().get("组织名称"));
        assertEquals(2, assets.query(viewer, "vehicles", new BusinessQueryBo(1, 20, Map.of())).total());
        assertEquals(0, assets.query(otherTenant, "vehicles", new BusinessQueryBo(1, 20, Map.of())).total());
        var sharedHistory = vehicleOrganizations.vehicleDataIdentity(viewer, vehicle);
        assertEquals(1L, sharedHistory.deptId());
        var monitored = monitoringService.query(sharedHistory, new BusinessQueryBo(1, 20, Map.of())).rows().stream()
                .filter(row -> vehicle.equals(row.get("id"))).findFirst().orElseThrow();
        assertEquals("上海车队", monitored.get("group"));
        assertEquals(1L, vehicleOrganizations.vehicleDataIdentity(viewer, null).deptId());
        assertEquals(3L, vehicleOrganizations.vehicleDataIdentity(otherTenant, vehicle).deptId());
        assertEquals(1, originalHistoryMapper.minutes(sharedHistory, "vehicleControlUnit", vehicle, 0, 60).size());
        assertEquals(1, originalHistoryMapper.report(sharedHistory, "energy", vehicle, day, day.plusDays(1)).size());
        assertEquals(1, jdbc.queryForObject("SELECT source_row FROM gb2_original_daily_report WHERE report_kind='signal-sync' AND vehicle_id=?",
                Integer.class, vehicle));
    }

    private static BusinessQueryBo query(Map<String, String> filters) {
        var combined = new java.util.LinkedHashMap<String, String>();
        combined.put("from", "2026-10-28");
        combined.put("to", "2026-10-28");
        combined.putAll(filters);
        return new BusinessQueryBo(1, 20, combined);
    }

    @Test
    @SuppressWarnings("unchecked")
    void reportsDecouplePositioningFromRunningAndOriginalGbosHistory() throws Exception {
        String nonGpsVehicle = createVehicle("CAN-NOGPS-" + UUID.randomUUID().toString().substring(0, 6));
        assertEquals(2, telemetry.ingest(a, List.of(
                new TelemetrySampleBo("nogps-1", nonGpsVehicle, START.plusSeconds(10),
                        0.0, 0.0, 48.0, 76.0, BigDecimal.valueOf(100), BigDecimal.valueOf(5), BigDecimal.ZERO,
                        true, false, 24.0, 22.0, false, false, "DEVICE", Map.of()),
                new TelemetrySampleBo("nogps-2", nonGpsVehicle, START.plusSeconds(130),
                        0.0, 0.0, 62.0, 74.0, BigDecimal.valueOf(112), BigDecimal.valueOf(8), BigDecimal.ZERO,
                        true, false, 24.0, 22.0, false, false, "DEVICE", Map.of()))));

        var replay = telemetry.playback(a, query(Map.of("vehicleId", nonGpsVehicle)));
        assertTrue(((List<?>) replay.get("points")).isEmpty());

        var runningPage = reports.query(a, "running", query(Map.of("vehicleId", nonGpsVehicle)));
        assertEquals(1, runningPage.rows().size());
        assertEquals(12.0, ((Number) runningPage.rows().getFirst().get("行驶里程(km)")).doubleValue(), 0.01);
        assertNull(runningPage.rows().getFirst().get("最后地理位置"));

        var nonGpsProfile = reports.vehicleProfile(a, query(Map.of("vehicleId", nonGpsVehicle)));
        var nonGpsSummary = (Map<String, Object>) nonGpsProfile.get("summary");
        assertEquals(2L, ((Number) nonGpsSummary.get("totalPoints")).longValue());
        assertEquals(0L, ((Number) nonGpsSummary.get("gpsPoints")).longValue());
        assertEquals(12.0, ((Number) nonGpsSummary.get("totalMileage")).doubleValue(), 0.01);
        assertEquals(62.0, ((Number) nonGpsSummary.get("maxSpeed")).doubleValue(), 0.01);
        var highlights = (List<String>) nonGpsProfile.get("highlights");
        assertTrue(highlights.stream().anyMatch(h -> h.contains("缺少有效 GPS 定位坐标") && h.contains("不受影响")));

        String sgVehicle = createVehicle("新加坡-999000001");
        var jdbc = new JdbcTemplate(source);
        long minuteEpoch = Instant.parse("2026-10-28T01:00:00Z").getEpochSecond();
        String jsonLines = """
                {"carNo":"新加坡-999000001","productCode":"P01","dataTime":"2026-10-28 09:00:40","S0101010048":54.5,"S0101010028":81.0,"S0101010054":1234.5}
                {"carNo":"新加坡-999000001","productCode":"P01","dataTime":"2026-10-28 09:00:10","S0101010048":32.0,"S0101010028":82.0,"S0101010054":1234.0}
                """;
        var gzBytes = new ByteArrayOutputStream();
        try (var gz = new GZIPOutputStream(gzBytes)) {
            gz.write(jsonLines.getBytes(StandardCharsets.UTF_8));
        }
        jdbc.update(
                "INSERT INTO gb2_original_signal_minute(tenant_id,dept_id,vehicle_id,system_name,minute_epoch,second_index,payload) VALUES(?,?,?,?,?,?,?)",
                "a", 1L, sgVehicle, "vehicleControlUnit", minuteEpoch, new byte[] {40, 10}, gzBytes.toByteArray());
        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "energy", Date.valueOf("2026-10-28"), 1, sgVehicle,
                """
                {"mileage":46.5,"runTime":120,"parkTime":60,"avgSpeed":23.25,"firstSoc":88,"lastSoc":74,"airRunTime":30,"airParkTime":5,"idleSpeed5Time":10,"idleSpeed5Count":1,"idleSpeed10Time":0,"idleSpeed10Count":0,"consumptionUit":18.4}
                """.strip());
        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "fault", Date.valueOf("2026-10-28"), 1, sgVehicle,
                """
                {"id":"f1","faultCode":"0x0BBB","faultType":"整车故障","faultName":"通讯异常","faultLevel":"二级故障","duration":45,"fromTime":"2026-10-28 09:00:15","toTime":"2026-10-28 09:01:00","vehicleNo":"新加坡-999000001"}
                """.strip());
        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "alarm-stat", Date.valueOf("2026-10-28"), 1, sgVehicle,
                """
                {"totalCount":2,"overspeed_name":"超速报警(平台)","overspeed_count":2}
                """.strip());

        var enabledReports = new ReportService(
                telemetry, telemetryMapper, fleetMapper, assetReadMapper, events, alarmEventMapper,
                monitoringService, originalHistoryProvider,
                new MockEnvironment().withProperty("gbos.original-history.enabled", "true"));

        var sgProfile = enabledReports.vehicleProfile(
                a, query(Map.of("vehicleId", sgVehicle, "subsystem", "vehicleControlUnit")));
        var sgSummary = (Map<String, Object>) sgProfile.get("summary");
        assertEquals(46.5, ((Number) sgSummary.get("totalMileage")).doubleValue(), 0.01);
        assertEquals(2L, ((Number) sgSummary.get("totalPoints")).longValue());
        assertEquals(0L, ((Number) sgSummary.get("gpsPoints")).longValue());
        assertEquals(54.5, ((Number) sgSummary.get("maxSpeed")).doubleValue(), 0.01);
        assertEquals(1L, ((Number) sgSummary.get("totalFaults")).longValue());
        assertEquals(3L, ((Number) sgSummary.get("totalAlarms")).longValue());

        var sgSub = (Map<String, Object>) sgProfile.get("subsystemAnalysis");
        assertEquals(2, ((Number) sgSub.get("sampleCount")).intValue());
        var fields = (List<String>) sgSub.get("availableFields");
        assertTrue(fields.contains("车速(km/h)"));
        assertFalse(fields.contains("S0101010048"));

        var sgRunning = enabledReports.query(a, "running", query(Map.of("vehicleId", sgVehicle)));
        assertEquals(1, sgRunning.rows().size());
        assertEquals(46.5, ((Number) sgRunning.rows().getFirst().get("行驶里程(km)")).doubleValue(), 0.01);

        var sgTrend = enabledReports.query(a, "mileage-trend", query(Map.of("vehicleId", sgVehicle)));
        assertEquals(0, new BigDecimal("46.5").compareTo((BigDecimal) sgTrend.summary().get("mileage")));
    }

    @Test
    void dailyReportSyncLinksOnlyRegisteredVehiclesAndKeepsOneToOneColumns() throws Exception {
        String sgId = String.valueOf(assets.vehicle(
                a, null, new RecordChangeBo(0L, Map.of(
                        "车牌号", "新加坡-999000001",
                        "能源类型", "纯电动")))
                .get("_id"));
        var jdbc = new JdbcTemplate(source);
        jdbc.update(
                "UPDATE gb2_vehicle_profile SET values_json = ? FORMAT JSON WHERE tenant_id = 'a' AND dept_id = 1 AND vehicle_id = ?",
                "{\"车牌号\":\"新加坡-999000001\",\"能源类型\":\"纯电动\",\"组织名称\":\"测试组织A\",\"原平台车辆ID\":\"99001\"}",
                sgId);
        String simId = createVehicle("SIM-001");
        telemetry.ingest(a, List.of(
                new TelemetrySampleBo("sim-1", simId, Instant.parse("2026-10-28T01:00:00Z"),
                        0.0, 0.0, 40.0, 80.0, BigDecimal.valueOf(100), BigDecimal.ZERO, BigDecimal.ZERO,
                        true, false, 24.0, 22.0, false, false, "DEVICE", Map.of()),
                new TelemetrySampleBo("sim-2", simId, Instant.parse("2026-10-28T01:02:00Z"),
                        0.0, 0.0, 45.0, 85.0, BigDecimal.valueOf(105), BigDecimal.ZERO, BigDecimal.ZERO,
                        true, false, 24.0, 22.0, false, false, "DEVICE", Map.of())));

        java.time.LocalDate day = java.time.LocalDate.of(2026, 10, 28);
        var energyRow1 = Map.<String, Object>ofEntries(
                Map.entry("vehicleId", "99001"), Map.entry("vehicleNo", "新加坡-999000001"),
                Map.entry("deptName", "新加坡"), Map.entry("vehicleModel", "W12"),
                Map.entry("clctDate", "2026-10-28"), Map.entry("firstSoc", 88),
                Map.entry("lastSoc", 74), Map.entry("mileage", 46.5),
                Map.entry("runTime", 120), Map.entry("parkTime", 60),
                Map.entry("consumptionUit", 18.4), Map.entry("brakeTotalCount", 12),
                Map.entry("pedal50Count", 3));
        var energyRow1FloatSoc = new java.util.LinkedHashMap<>(energyRow1);
        energyRow1FloatSoc.put("firstSoc", 88.0);
        var energyRow2 = Map.<String, Object>of(
                "vehicleId", "88888", "vehicleNo", "未导入实车-88888", "deptName", "其他组织",
                "mileage", 99.9, "runTime", 90);
        var energyReceipt = syncService.importDailyRecords(a, "energy", day, 2, List.of(energyRow1, energyRow2));
        assertEquals(2, energyReceipt.rows());
        assertEquals(1, energyReceipt.addedDays());
        assertEquals(1, syncService.importDailyRecords(a, "energy", day, 2, List.of(energyRow1FloatSoc, energyRow2)).existingDays());

        syncService.importDailyRecords(a, "charge", day, 2, List.of(
                Map.<String, Object>ofEntries(
                        Map.entry("vehicleId", "99001"), Map.entry("vehicleNo", "新加坡-999000001"),
                        Map.entry("deptName", "新加坡"), Map.entry("vinCode", "VIN-SG-01"),
                        Map.entry("clctDate", "2026-10-28"), Map.entry("startTime", "2026-10-28 10:00:00"),
                        Map.entry("endTime", "2026-10-28 10:30:00"), Map.entry("startSOC", 40),
                        Map.entry("endSOC", 90), Map.entry("chargeTime", "00:30:00"),
                        Map.entry("chargeCapacity", 55.2)),
                Map.<String, Object>of(
                        "vehicleId", "88888", "vehicleNo", "未导入实车-88888", "clctDate", "2026-10-28",
                        "startTime", "2026-10-28 10:00:00", "chargeCapacity", 12.0)));

        syncService.importDailyRecords(a, "fault", day, 2, List.of(
                Map.<String, Object>ofEntries(
                        Map.entry("vehicleId", "99001"), Map.entry("vehicleNo", "新加坡-999000001"),
                        Map.entry("showName", "新加坡-999000001"), Map.entry("deptName", "新加坡"),
                        Map.entry("energyType", "1"), Map.entry("faultType", "电池故障"),
                        Map.entry("faultLevel", "二级"), Map.entry("faultName", "绝缘偏低"),
                        Map.entry("faultCode", "P0AA6"), Map.entry("fromTime", "2026-10-28 09:10:00"),
                        Map.entry("toTime", "2026-10-28 09:11:00"), Map.entry("duration", 60)),
                Map.<String, Object>of(
                        "vehicleId", "88888", "vehicleNo", "未导入实车-88888",
                        "faultCode", "P9999", "fromTime", "2026-10-28 09:10:00", "duration", 10)));

        syncService.importDailyRecords(a, "alarm-stat", day, 2, List.of(
                Map.<String, Object>of(
                        "vehicleId", "99001", "vehicleNo", "新加坡-999000001", "deptName", "新加坡",
                        "totalCount", 4, "mileage", 50.0, "202_name", "超速报警(平台)", "202_count", 4),
                Map.<String, Object>of(
                        "vehicleId", "88888", "vehicleNo", "未导入实车-88888",
                        "totalCount", 99, "202_name", "超速报警(平台)", "202_count", 99)));

        var coverage = originalHistoryMapper.sourceCoverage(a, day, day);
        assertEquals(4, coverage.size());

        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "source-running", Date.valueOf("2026-10-28"), 1, sgId,
                """
                {"车辆":"新加坡-999000001","日期":"2026-10-28","终端号":"T-SG01","组织名称":"新加坡","里程(km)":47.2,"里程计算方式":"仪表里程","运行时长":"02:00:00","停车时长":"01:00:00","离线时长":"21:00:00"}
                """.strip());
        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "source-running", Date.valueOf("2026-10-28"), 2, null,
                """
                {"车辆":"未导入实车-88888","_sourceVehicle":"未导入实车-88888","日期":"2026-10-28","里程(km)":999.0,"运行时长":"05:00:00"}
                """.strip());

        var mockEnv = new MockEnvironment().withProperty("gbos.original-history.enabled", "true");
        var enabledAlarms = new AlarmEventService(
                alarmEventMapper, fleet, assets, documentMapper, businessDocuments,
                fleetMapperProvider, originalHistoryProvider, mockEnv);
        var enabledReports = new ReportService(
                telemetry, telemetryMapper, fleetMapper, assetReadMapper, enabledAlarms, alarmEventMapper,
                monitoringService, originalHistoryProvider, mockEnv);

        var energyRows = enabledReports.query(a, "energy", query(Map.of())).rows();
        assertEquals(2, energyRows.size());
        assertTrue(energyRows.stream().noneMatch(r -> "未导入实车-88888".equals(r.get("车辆"))));
        var sgEnergy = energyRows.stream().filter(r -> "新加坡-999000001".equals(r.get("车辆"))).findFirst().orElseThrow();
        assertTrue(sgEnergy.containsKey("所属组织"));
        assertTrue(sgEnergy.containsKey("开始SOC(%)"));
        assertTrue(sgEnergy.containsKey("结束SOC(%)"));
        assertTrue(sgEnergy.containsKey("制动次数"));
        assertTrue(sgEnergy.containsKey("油门踏板深度超过50%次数"));

        var chargeRows = enabledReports.query(a, "charge", query(Map.of())).rows();
        assertTrue(chargeRows.stream().anyMatch(r -> "新加坡-999000001".equals(r.get("车辆"))));
        assertTrue(chargeRows.stream().noneMatch(r -> "未导入实车-88888".equals(r.get("车辆"))));
        var sgCharge = chargeRows.stream().filter(r -> "新加坡-999000001".equals(r.get("车辆"))).findFirst().orElseThrow();
        assertEquals("00:30:00", sgCharge.get("充电时长"));
        assertEquals("VIN-SG-01", sgCharge.get("VIN"));
        assertEquals("新加坡", sgCharge.get("所属组织"));

        var faultRows = enabledReports.query(a, "fault", query(Map.of())).rows();
        assertEquals(1, faultRows.size());
        assertEquals("P0AA6", faultRows.getFirst().get("故障码"));
        assertEquals("纯电动", faultRows.getFirst().get("能源类型"));
        assertEquals(60, ((Number) faultRows.getFirst().get("持续时间(秒)")).intValue());

        var statRows = enabledReports.query(a, "alarm-stat", query(Map.of())).rows();
        assertEquals(1, statRows.size());
        assertEquals(4L, ((Number) statRows.getFirst().get("超速报警(平台)次数")).longValue());
        org.junit.jupiter.api.Assertions.assertNotNull(statRows.getFirst().get("超速报警(平台)百公里次数"));

        var runningRows = enabledReports.query(a, "running", query(Map.of("显示未运行车辆", "true"))).rows();
        assertTrue(runningRows.stream().noneMatch(r -> "未导入实车-88888".equals(r.get("车辆"))));
        var sgRunning = runningRows.stream().filter(r -> "新加坡-999000001".equals(r.get("车辆"))).findFirst().orElseThrow();
        assertEquals("02:00:00", sgRunning.get("运行时长"));
        assertEquals("T-SG01", sgRunning.get("终端号"));
        assertEquals("仪表里程", sgRunning.get("里程计算方式"));

        var linked = syncService.linkedVehicles(a);
        assertEquals(1, linked.size());
        assertEquals("99001", linked.getFirst().externalId());
        assertEquals("测试组织A", linked.getFirst().orgPath());

        long sigMinEpoch = Instant.parse("2026-10-28T01:05:00Z").getEpochSecond();
        assertThrows(BusinessFault.class, () -> syncService.importSignalChunk(
                a, sgId, day, List.of("整车控制器"), 0, null));
        assertThrows(BusinessFault.class, () -> syncService.importSignalChunk(
                a, sgId, day, List.of("整车控制器"), 1,
                List.of(new OriginalSync.SignalMinuteBlock(
                        "整车控制器", sigMinEpoch, "LQ==", "WA==", 1))));
        assertTrue(syncService.signalCoverage(a, day, day).stream().allMatch(row -> row.confirmedSystems().isEmpty()));
        var gzipOut = new ByteArrayOutputStream();
        try (var gz = new GZIPOutputStream(gzipOut)) {
            gz.write("""
                    {"carNo":"新加坡-999000001","productCode":"P01","dataTime":"2026-10-28 09:05:45","S0101010048":42.5}
                    {"carNo":"新加坡-999000001","productCode":"P01","dataTime":"2026-10-28 09:05:15","S0101010048":31.0}
                    """.getBytes(StandardCharsets.UTF_8));
        }
        var sigReceipt = syncService.importSignalChunk(
                a,
                sgId,
                day,
                List.of("整车控制器", "动力电池"),
                2,
                List.of(new OriginalSync.SignalMinuteBlock(
                        "整车控制器",
                        sigMinEpoch,
                        java.util.Base64.getEncoder().encodeToString(new byte[] {45, 15}),
                        java.util.Base64.getEncoder().encodeToString(gzipOut.toByteArray()),
                        2)));
        assertEquals(2, sigReceipt.rows());
        assertEquals(1, sigReceipt.addedDays());

        var sigCov = syncService.signalCoverage(a, day, day);
        assertEquals(1, sigCov.size());
        assertTrue(sigCov.getFirst().syncedSystems().containsAll(List.of("vehicleControlUnit", "PowerBattery")));
        assertEquals(Map.of("vehicleControlUnit", 2, "PowerBattery", 0), sigCov.getFirst().confirmedSystems());
        assertEquals(1L, sigCov.getFirst().minutes());
        var confirmedOnly = syncService.verifiedSignalCoverage(a, day, day, sgId);
        assertEquals(1, confirmedOnly.size());
        assertEquals(sigCov.getFirst().confirmedSystems(), confirmedOnly.getFirst().confirmedSystems());
        assertEquals(0, confirmedOnly.getFirst().minutes());
        assertTrue(syncService.verifiedSignalCoverage(a, day, day, simId).isEmpty());

        var vcuPage = originalHistoryProvider.getIfAvailable()
                .signals(a, "vehicleControlUnit", query(Map.of("vehicleId", sgId)));
        assertEquals(2L, vcuPage.total());

        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "fault", Date.valueOf("2026-10-28"), 99, sgId,
                """
                {"vehicleId":"99001","vehicleNo":"新加坡-999000001","showName":"新加坡-999000001","deptName":"新加坡","energyType":"1","faultType":"整车故障","faultLevel":"","faultName":"未知故障","faultCode":"0x044E","fromTime":"2026-10-28 09:20:00","toTime":"2026-10-28 09:21:00","duration":60}
                """.strip());
        var decQueryFaults = enabledAlarms.query(a, query(Map.of("faultOnly", "true", "faultCode", "01102"))).rows();
        assertEquals(1, decQueryFaults.size());
        assertEquals("0x044E", decQueryFaults.getFirst().get("故障码"));
        assertEquals("01102", decQueryFaults.getFirst().get("十进制故障码"));
        String faultDesc = String.valueOf(decQueryFaults.getFirst().get("故障描述"));
        assertTrue(faultDesc.contains("蓄电池电压过低") || faultDesc.contains("测试用电压信号越限"));

        // Verify detail() resolves both hyphenated and pipe-delimited original fault/alarm IDs with tenant isolation.
        var byHyphenId = enabledAlarms.detail(a, "orig-fault-" + sgId + "-2026-10-28-99");
        assertEquals(sgId, byHyphenId.get("vehicleId"));
        assertEquals("0x044E", byHyphenId.get("故障码"));
        assertEquals("orig-fault|" + sgId + "|2026-10-28|99", byHyphenId.get("_id"));
        var byPipeId = enabledAlarms.detail(a, "orig-fault|" + sgId + "|2026-10-28|99");
        assertEquals("01102", byPipeId.get("十进制故障码"));
        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "source-alarm-events", Date.valueOf("2026-10-28"), 1, sgId,
                """
                {"车辆":"新加坡-999000001","报警类型":"超速报警(平台)","报警等级":"其他","处理状态":"未处理","报警开始时间":"2026-10-28 09:20:00","报警结束时间":"2026-10-28 09:20:05","持续时长":"00:00:05"}
                """.strip());
        var byAlarmPipeId = enabledAlarms.detail(a, "orig-alarm|" + sgId + "|2026-10-28|1");
        assertEquals(sgId, byAlarmPipeId.get("vehicleId"));
        assertEquals("超速报警(平台)", byAlarmPipeId.get("报警类型"));
        var otherTenant = new RequestIdentity("b", 1L, 2L);
        assertThrows(com.wisdommotor.gbos.domain.business.support.BusinessFault.class,
                () -> enabledAlarms.detail(otherTenant, "orig-fault-" + sgId + "-2026-10-28-99"));

        // Phase 1 深度报表验证：故障时长分档/未收录码/并发故障簇 + 总体运行 <1km 低里程异常屏蔽
        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "fault", Date.valueOf("2026-10-28"), 100, sgId,
                """
                {"vehicleId":"99001","vehicleNo":"新加坡-999000001","showName":"新加坡-999000001","deptName":"新加坡","energyType":"1","faultType":"电机故障","faultLevel":"3","faultName":"未知故障","faultCode":"03047","fromTime":"2026-10-28 09:20:30","toTime":"2026-10-28 09:50:30","duration":1860}
                """.strip());
        jdbc.update(
                "INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload) VALUES(?,?,?,?,?,?,? FORMAT JSON)",
                "a", 1L, "energy", Date.valueOf("2026-10-27"), 101, sgId,
                """
                {"vehicleId":"99001","vehicleNo":"新加坡-999000001","deptName":"新加坡","mileage":"0.60","consumptionUit":"3.04","runTime":"10","parkTime":"20","avgSpeed":"12"}
                """.strip());
        @SuppressWarnings("unchecked")
        var phase1Profile = enabledReports.vehicleProfile(a, query(Map.of(
                "vehicleId", sgId,
                "from", "2026-10-27",
                "to", "2026-10-28",
                "reportTemplate", "fault_vcu",
                "minFaultLevel", "3",
                "minFaultDurationSec", "10")));
        @SuppressWarnings("unchecked")
        var faultReport = (Map<String, Object>) phase1Profile.get("faultReport");
        assertNotNull(faultReport);
        @SuppressWarnings("unchecked")
        var frSummary = (Map<String, Object>) faultReport.get("summary");
        assertEquals(2, ((Number) frSummary.get("totalCount")).intValue());
        assertEquals(1, ((Number) frSummary.get("uncataloguedCodeCount")).intValue());
        @SuppressWarnings("unchecked")
        var buckets = (List<Map<String, Object>>) faultReport.get("durationBuckets");
        assertEquals(4, buckets.size());
        assertEquals(1, ((Number) buckets.getFirst().get("count")).intValue()); // >30m: 1860s
        @SuppressWarnings("unchecked")
        var clusters = (List<Map<String, Object>>) faultReport.get("clusters");
        assertEquals(1, clusters.size());
        assertEquals(2, ((Number) clusters.getFirst().get("count")).intValue());

        @SuppressWarnings("unchecked")
        var fleetOps = (Map<String, Object>) phase1Profile.get("fleetOps");
        assertNotNull(fleetOps);
        @SuppressWarnings("unchecked")
        var outliers = (List<Map<String, Object>>) fleetOps.get("lowMileageOutliers");
        assertFalse(outliers.isEmpty());
        assertEquals("2026-10-27", outliers.getFirst().get("date"));

        // Phase 2 1Hz 物理引擎验证：上电瞬态过滤 + ffill(1) 能量回收积分 + 行程切分 + 充电窗口容量反推
        long p2Min0 = Instant.parse("2026-10-29T01:00:00Z").getEpochSecond(); // BJ 09:00
        long p2Min1 = p2Min0 + 60;
        long p2Min2 = p2Min0 + 120;
        byte[] p2Sec0 = new byte[4];
        StringBuilder p2Lines0 = new StringBuilder();
        // t0: 0xFFFF startup transient
        p2Sec0[0] = 0;
        p2Lines0.append("{\"dataTime\":\"2026-10-29 09:00:00\",\"S0101010048\":0,\"S0101010034\":6553.5,\"S0101010031\":5553.5,\"S0101010028\":80.0}\n");
        // t1..t3: driving discharge -> missing volt drop (ffill) -> braking regen
        p2Sec0[1] = 1;
        p2Lines0.append("{\"dataTime\":\"2026-10-29 09:00:01\",\"S0101010048\":40,\"S0101010034\":650,\"S0101010031\":100,\"S0101010028\":79.8,\"S0101010019\":25}\n");
        p2Sec0[2] = 2;
        p2Lines0.append("{\"dataTime\":\"2026-10-29 09:00:02\",\"S0101010048\":50,\"S0101010031\":120}\n");
        p2Sec0[3] = 3;
        p2Lines0.append("{\"dataTime\":\"2026-10-29 09:00:03\",\"S0101010048\":55,\"S0101010034\":650,\"S0101010031\":-100,\"S0101010016\":20,\"S0101010014\":\"未充电\"}\n");

        byte[] p2Sec1 = new byte[60];
        StringBuilder p2Lines1 = new StringBuilder();
        for (int s = 0; s < 60; s++) {
            p2Sec1[s] = (byte) s;
            p2Lines1.append(String.format(java.util.Locale.ROOT,
                    "{\"dataTime\":\"2026-10-29 09:01:%02d\",\"S0101010048\":48,\"S0101010034\":650,\"S0101010031\":%s,\"S0101010028\":%.1f,\"S0101010016\":%s}\n",
                    s, (s < 30 ? "80" : "-120"), 79.5 - s * 0.01, (s >= 30 ? "15" : "0")));
        }
        // Charging block in min 2 (speed=0, V=660, I=-1000? use -900 -> ~10kWh over 60s? actually 660*900*60/3.6e6 = 9.9 kWh)
        byte[] p2Sec2 = new byte[60];
        StringBuilder p2Lines2 = new StringBuilder();
        for (int s = 0; s < 60; s++) {
            p2Sec2[s] = (byte) s;
            p2Lines2.append(String.format(java.util.Locale.ROOT,
                    "{\"dataTime\":\"2026-10-29 09:02:%02d\",\"S0101010048\":0,\"S0101010034\":660,\"S0101010031\":-900,\"S0101010028\":%.1f,\"S0101010014\":\"充电中\"}\n",
                    s, 50.0 + (s / 59.0) * 8.0));
        }

        syncService.importSignalChunk(
                a, sgId, LocalDate.of(2026, 10, 29), List.of("整车控制器"), 124,
                List.of(
                        new OriginalSync.SignalMinuteBlock("整车控制器", p2Min0,
                                java.util.Base64.getEncoder().encodeToString(p2Sec0),
                                java.util.Base64.getEncoder().encodeToString(gzipBytes(p2Lines0.toString())), 4),
                        new OriginalSync.SignalMinuteBlock("整车控制器", p2Min1,
                                java.util.Base64.getEncoder().encodeToString(p2Sec1),
                                java.util.Base64.getEncoder().encodeToString(gzipBytes(p2Lines1.toString())), 60),
                        new OriginalSync.SignalMinuteBlock("整车控制器", p2Min2,
                                java.util.Base64.getEncoder().encodeToString(p2Sec2),
                                java.util.Base64.getEncoder().encodeToString(gzipBytes(p2Lines2.toString())), 60)));

        @SuppressWarnings("unchecked")
        var regenProfile = enabledReports.vehicleProfile(a, query(Map.of(
                "vehicleId", sgId, "from", "2026-10-29", "to", "2026-10-29",
                "reportTemplate", "regen_trip", "electricityPrice", "0.8")));
        @SuppressWarnings("unchecked")
        var regenReport = (Map<String, Object>) regenProfile.get("regenReport");
        assertNotNull(regenReport);
        assertEquals("available", regenReport.get("status"));
        @SuppressWarnings("unchecked")
        var rSum = (Map<String, Object>) regenReport.get("summary");
        assertTrue(((Number) rSum.get("regenKwh")).doubleValue() > 0.5);
        assertTrue(((Number) rSum.get("savedCostYuan")).doubleValue() > 0.4);
        assertEquals(1, ((Number) rSum.get("validTripCount")).intValue());
        assertNotNull(rSum.get("estimatedCapacityKwh"));
        @SuppressWarnings("unchecked")
        var qStats = (List<Map<String, Object>>) regenReport.get("qualityStats");
        assertEquals(1L, ((Number) qStats.getFirst().get("startupTransientsV")).longValue());
        assertEquals(1L, ((Number) qStats.getFirst().get("startupTransientsI")).longValue());

        var candidate = new OriginalSync.SourceVehicle(88888, "未导入实车-88888", "T-88888", "", List.of(List.of("其他组织")));
        var added = syncService.registerVehicles(a, List.of(candidate));
        assertEquals(1, added.addedVehicles());
        assertEquals(5, added.linkedReportRows());
        assertEquals("其他组织", added.vehicles().getFirst().orgPath());
        var addedReport = enabledReports.query(a, "running", query(Map.of(
                "vehicleId", added.vehicles().getFirst().vehicleId()))).rows();
        assertEquals(1, addedReport.size());
        assertEquals("ORIGINAL_GBOS", addedReport.getFirst().get("source"));
        assertEquals("05:00:00", addedReport.getFirst().get("运行时长"));
        var repeated = syncService.registerVehicles(a, List.of(candidate));
        assertEquals(0, repeated.addedVehicles());
        assertEquals(0, repeated.linkedReportRows());
        assertEquals(added.vehicles(), repeated.vehicles());

        String addedId = added.vehicles().getFirst().vehicleId();
        assets.vehicle(a, addedId, new RecordChangeBo(0L, Map.of("车牌号", "管理员统一名称")));
        var renamed = syncService.linkedVehicles(a).stream()
                .filter(vehicle -> addedId.equals(vehicle.vehicleId())).findFirst().orElseThrow();
        assertEquals("管理员统一名称", renamed.plateNo());
        assertEquals("未导入实车-88888", renamed.sourcePlateNo());
        assertEquals("88888", renamed.externalId());
        assertEquals("其他组织", renamed.orgPath());
        assertEquals(0, syncService.registerVehicles(a, List.of(candidate)).addedVehicles());

        assertEquals("测试车队", assets.renameOrganization(a, "测试组织A", "测试车队"));
        assertEquals("测试车队", assets.organizationName(a));
        var scopedVehicles = assets.query(a, "vehicles", new BusinessQueryBo(1, 20,
                Map.of("vehicleIds", addedId + ",unknown-id")));
        assertEquals(1, scopedVehicles.total());
        assertEquals(addedId, scopedVehicles.rows().getFirst().get("_id"));
        assertEquals("未分配组织", scopedVehicles.rows().getFirst().get("组织名称"));
        assertThrows(BusinessFault.class, () -> assets.renameOrganization(a, "测试组织A", "过期名称"));
        assertEquals("测试车队", assets.organizationName(a));
    }

    @Test
    void signalCurvesEnvelopeDailySpeedAndSpikeGuardWorkEndToEnd() throws Exception {
        String veh = String.valueOf(assets.vehicle(
                a, null, new RecordChangeBo(0L, Map.of("车牌号", "测试高速车-01", "能源类型", "纯电动")))
                .get("_id"));
        var jdbc = new JdbcTemplate(source);
        jdbc.update(
                "UPDATE gb2_vehicle_profile SET values_json = ? FORMAT JSON WHERE tenant_id = 'a' AND dept_id = 1 AND vehicle_id = ?",
                "{\"车牌号\":\"测试高速车-01\",\"能源类型\":\"纯电动\",\"组织名称\":\"测试组织A\",\"原平台车辆ID\":\"77001\"}",
                veh);

        var zone = java.time.ZoneId.of("Asia/Shanghai");
        Instant base = Instant.parse("2026-12-10T03:00:00Z"); // 11:00:00 Beijing
        long minEpoch = Math.floorDiv(base.getEpochSecond(), 60) * 60;
        // Inject 1 isolated spike at +1s (137 km/h followed by 0 km/h) plus real continuous acceleration 95..101..96 km/h
        byte[] idx = new byte[] { 1, 2, 10, 11, 12, 13, 14, 15 };
        var ndjson = String.join("\n",
                line("测试高速车-01", base.plusSeconds(1), 137.0, 80.0),
                line("测试高速车-01", base.plusSeconds(2), 0.0, 80.0),
                line("测试高速车-01", base.plusSeconds(10), 95.0, 79.8),
                line("测试高速车-01", base.plusSeconds(11), 98.0, 79.7),
                line("测试高速车-01", base.plusSeconds(12), 101.0, 79.6),
                line("测试高速车-01", base.plusSeconds(13), 99.0, 79.5),
                line("测试高速车-01", base.plusSeconds(14), 96.0, 79.4),
                line("测试高速车-01", base.plusSeconds(15), 94.0, 79.3));
        jdbc.update("""
                INSERT INTO gb2_original_signal_minute
                  (tenant_id,dept_id,vehicle_id,system_name,minute_epoch,second_index,payload,cos_key,payload_sha256)
                VALUES ('a',1,?,'vehicleControlUnit',?,?,?,?,NULL)
                """, veh, minEpoch, idx, gzipBytes(ndjson), null);

        // Energy daily report provides fleet-wide moving avg speed 36.5 km/h; alarm-events provides 97.7 km/h on 12-09 (no VCU minutes on 12-09)
        jdbc.update("""
                INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload)
                VALUES ('a',1,'energy','2026-12-09',1,?, ? FORMAT JSON)
                """, veh, "{\"vehicleNo\":\"测试高速车-01\",\"mileage\":120,\"runTime\":200,\"avgSpeed\":36.5,\"firstSoc\":90,\"lastSoc\":40}");
        jdbc.update("""
                INSERT INTO gb2_original_daily_report(tenant_id,dept_id,report_kind,report_date,source_row,vehicle_id,payload)
                VALUES ('a',1,'source-alarm-events','2026-12-09',1,?, ? FORMAT JSON)
                """, veh, "{\"车辆\":\"测试高速车-01\",\"报警类型\":\"超速报警(平台)\",\"车速(km/h)\":\"97.7\",\"报警开始时间\":\"2026-12-09 16:44:15\"}");

        var enabledReports = new ReportService(
                telemetry, telemetryMapper, fleetMapper, assetReadMapper, events, alarmEventMapper,
                monitoringService, originalHistoryProvider,
                new MockEnvironment().withProperty("gbos.original-history.enabled", "true"));

        var profile = enabledReports.vehicleProfile(a, new BusinessQueryBo(1, 20, Map.of(
                "vehicleId", veh,
                "subsystem", "vehicleControlUnit",
                "from", "2026-12-09",
                "to", "2026-12-10")));

        @SuppressWarnings("unchecked")
        var dailySpeed = (List<Map<String, Object>>) profile.get("dailySpeed");
        var day09 = dailySpeed.stream().filter(r -> "2026-12-09".equals(r.get("date"))).findFirst().orElseThrow();
        assertEquals(36.5, ((Number) day09.get("avgSpeed")).doubleValue(), 0.01);
        assertEquals(97.7, ((Number) day09.get("maxSpeed")).doubleValue(), 0.01);

        var day10 = dailySpeed.stream().filter(r -> "2026-12-10".equals(r.get("date"))).findFirst().orElseThrow();
        assertEquals(101.0, ((Number) day10.get("maxSpeed")).doubleValue(), 0.01);

        @SuppressWarnings("unchecked")
        var sub = (Map<String, Object>) profile.get("subsystemAnalysis");
        @SuppressWarnings("unchecked")
        var numSignals = (List<Map<String, Object>>) sub.get("numericSignals");
        var speedSig = numSignals.stream().filter(s -> "车速(km/h)".equals(s.get("field"))).findFirst().orElseThrow();
        assertEquals(101.0, ((Number) speedSig.get("max")).doubleValue(), 0.01);
        @SuppressWarnings("unchecked")
        var speedSeries = (List<Map<String, Object>>) speedSig.get("series");
        assertTrue(speedSeries.size() >= 7);
        assertTrue(speedSeries.stream().noneMatch(pt -> ((Number) pt.get("value")).doubleValue() > 110.0));
        var socSig = numSignals.stream().filter(s -> "电池荷电状态(%)".equals(s.get("field"))).findFirst().orElseThrow();
        @SuppressWarnings("unchecked")
        var socSeries = (List<Map<String, Object>>) socSig.get("series");
        assertEquals(8, socSeries.size());
        assertEquals(1, ((Number) sub.get("filteredTransientCount")).intValue());
    }

    private static String line(String plate, Instant at, double speed, double soc) {
        String bj = java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")
                .withZone(java.time.ZoneId.of("Asia/Shanghai")).format(at);
        return "{\"carNo\":\"" + plate + "\",\"productCode\":\"P1\",\"dataTime\":\"" + bj
                + "\",\"S0101010048\":" + speed + ",\"S0101010028\":" + soc + "}";
    }

    private static byte[] gzipBytes(String text) throws Exception {
        var out = new ByteArrayOutputStream();
        try (var gz = new GZIPOutputStream(out)) {
            gz.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return out.toByteArray();
    }
}
