package com.wisdommotor.gbos.business.workflow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.config.business.CanArchiveProperties;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateVehicleBo;
import com.wisdommotor.gbos.domain.business.protocol.bo.CanFrameBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.bo.RecordChangeBo;
import com.wisdommotor.gbos.mapper.business.telemetry.CanSecondMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanArchiveMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.protocol.ProtocolRegistryService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.SignalService;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveStorage;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveService;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveMaintenance;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanSecondPipeline;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanSecondArchive;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.transaction.PlatformTransactionManager;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@Tag("dev")
@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes = {BusinessWorkflowTest.Config.class, CanSecondWorkflowTest.ArchiveConfig.class})
@TestPropertySource(properties = {"gbos.can-seconds.enabled=true", "gbos.can-seconds.legacy-index-enabled=true",
        "gbos.can-archive.replay-index-enabled=true"})
class CanSecondWorkflowTest {
    private static final RequestIdentity OWNER = new RequestIdentity("a", 1L, 11L);
    private static final RequestIdentity OTHER = new RequestIdentity("b", 1L, 22L);

    @Configuration
    static class ArchiveConfig {
        @Bean TestStorage storage() { return new TestStorage(); }

        @Bean ThreadPoolTaskScheduler canArchiveScheduler() { return new ThreadPoolTaskScheduler(); }

        @Bean CanArchiveService rawArchive(CanArchiveMapper mapper, TestStorage storage, ObjectMapper json,
                                           BusinessDocuments documents, PlatformTransactionManager transactions,
                                           FleetService fleet, CanReceptionMapper reception) {
            return new CanArchiveService(mapper, storage, json, documents, transactions,
                    new CanArchiveProperties(null, null, null, null, true), fleet, reception);
        }

        @Bean CanSecondArchive archive(CanSecondMapper mapper, TestStorage storage,
                                       ObjectMapper json, PlatformTransactionManager transactions) {
            return new CanSecondArchive(mapper, storage, json, transactions, true, 600, false);
        }
    }

    static class TestStorage implements CanArchiveStorage {
        private final Map<String, byte[]> objects = new HashMap<>();
        private boolean unavailable;
        public void put(String key, byte[] data) {
            if (unavailable) throw new IllegalStateException("模拟 COS 不可用");
            objects.put(key, data.clone());
        }
        public byte[] get(String key) { return objects.get(key).clone(); }
    }

    @Autowired DataSource source;
    @Autowired FleetService fleet;
    @Autowired ProtocolRegistryService protocols;
    @Autowired SignalService signals;
    @Autowired CanSecondArchive archive;
    @Autowired TestStorage storage;
    @Autowired CanArchiveService rawArchive;
    @Autowired CanSecondPipeline pipeline;

    @BeforeEach
    void loadSchema() {
        var fixture = new BusinessWorkflowTest();
        fixture.source = source;
        fixture.prepare();
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V020__can_archive.sql"),
                new ClassPathResource("db/migration/V021__can_seconds.sql"),
                new ClassPathResource("db/migration/V022__legacy_signal_seconds.sql"),
                new ClassPathResource("db/migration/V023__can_archive_event_fingerprints.sql")).execute(source);
        storage.objects.clear();
        storage.unavailable = false;
    }

    @Test
    void usesProtocolSystemsAndReadsSameSecondsAcrossHotAndCosAfterCleanup() {
        var db = new JdbcTemplate(source);
        String vehicle = fleet.createVehicle(OWNER, new CreateVehicleBo("VIN-SECONDS", "SIM-SECONDS", "纯电动")).id();
        String protocol = String.valueOf(protocols.save(OWNER, "version", null,
                new RecordChangeBo(0, Map.of("协议名称", "SECONDS", "协议版本", "V1", "适用范围", "SIMULATION_ONLY"))).get("_id"));
        rule("整车控制器", "车速", "0x123");
        rule("整车控制器", "转速", "0x124");
        rule("动力电池", "电压", "0x125");
        rule("驱动电机", "电流", "0x126");

        Instant minute = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(720);
        Instant second = minute.plusSeconds(5);
        Instant recent = minute.plusSeconds(90);
        // 历史格式兼容性：旧数据只写过原子系统明细。
        db.update("INSERT INTO gb2_signal_fact(tenant_id,dept_id,vehicle_id,event_key,system_name,recorded_at,source,values_json)"
                + " VALUES('a',1,?,'legacy-1','vehicleControlUnit',?,'SIMULATION','{\"旧值\":6}')",
                vehicle, Timestamp.from(minute.minusSeconds(1)));
        db.update("INSERT INTO gb2_signal_legacy_second VALUES ('a',1,'vehicleControlUnit',?,?)",
                minute.minusSeconds(1).getEpochSecond(), vehicle);

        var speed = frame(vehicle, protocol, "speed-new", second.plusMillis(700), "0x123", 40);
        assertEquals(1, signals.ingest(OWNER, List.of(speed)));
        assertEquals(3, signals.ingest(OWNER, List.of(
                frame(vehicle, protocol, "rpm", second.plusMillis(450), "0x124", 50),
                frame(vehicle, protocol, "battery", second.plusMillis(25), "0x125", 24),
                frame(vehicle, protocol, "motor", second.plusMillis(30), "0x126", 35))));
        assertEquals(1, signals.ingest(OWNER, List.of(frame(vehicle, protocol, "speed-hot", recent, "0x123", 42))));
        assertEquals(0, signals.ingest(OWNER, List.of(speed)));
        assertEquals(4, rows(db));
        assertTrue(db.queryForList("SELECT payload FROM gb2_can_second", byte[].class).stream()
                .allMatch(bytes -> bytes.length > 4 && Byte.toUnsignedInt(bytes[0]) == 0x28
                        && Byte.toUnsignedInt(bytes[1]) == 0xB5 && Byte.toUnsignedInt(bytes[2]) == 0x2F
                        && Byte.toUnsignedInt(bytes[3]) == 0xFD));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM gb2_signal_fact", Integer.class));

        var query = new BusinessQueryBo(1, 20, Map.of("from", minute.minusSeconds(10).toString(),
                "to", recent.plusSeconds(1).toString(), "vehicleId", vehicle));
        var vcu = signals.query(OWNER, "vehicleControlUnit", query);
        assertEquals(3, vcu.total());
        assertEquals(40, value(vcu.rows().get(1), "车速"));
        assertEquals(50, value(vcu.rows().get(1), "转速"));
        var battery = signals.query(OWNER, "PowerBattery", query);
        var motor = signals.query(OWNER, "DrivingMotor", query);
        assertEquals(24, value(battery.rows().getFirst(), "电压"));
        assertEquals(35, value(motor.rows().getFirst(), "电流"));

        Instant sweep = minute.plusSeconds(660);
        assertEquals(0, archive.runDue(sweep));
        db.update("UPDATE gb2_can_second SET updated_at=? WHERE sample_second<?",
                Timestamp.from(sweep.minusSeconds(600)), recent.getEpochSecond());
        storage.unavailable = true;
        assertEquals(0, archive.runDue(sweep));
        assertEquals(4, rows(db));
        storage.unavailable = false;
        assertEquals(3, archive.runDue(sweep));
        assertEquals(1, rows(db));
        assertEquals(3, storage.objects.size());
        String day = minute.atZone(java.time.ZoneId.of("Asia/Shanghai")).toLocalDate().toString();
        assertTrue(storage.objects.keySet().stream().allMatch(key ->
                key.contains("/SIM-SECONDS_" + vehicle + "/" + day + "/decoded/")));
        assertEquals(vcu, signals.query(OWNER, "vehicleControlUnit", query));
        var reportWindow = com.wisdommotor.gbos.domain.business.telemetry.QueryWindow.from(query.filters());
        var reportRows = signals.reportSamples(OWNER, "vehicleControlUnit", List.of(vehicle), reportWindow);
        assertEquals(vcu.rows().reversed(), reportRows);
        assertTrue(signals.reportSamples(OTHER, "vehicleControlUnit", List.of(vehicle), reportWindow).isEmpty());
        assertEquals(battery, signals.query(OWNER, "PowerBattery", query));
        assertEquals(motor, signals.query(OWNER, "DrivingMotor", query));
        assertEquals(0, signals.query(OTHER, "vehicleControlUnit", query).total());
        var page = signals.query(OWNER, "vehicleControlUnit", new BusinessQueryBo(2, 1, query.filters()));
        assertEquals(List.of(vcu.rows().get(1)), page.rows());

        signals.ingest(OWNER, List.of(frame(vehicle, protocol, "late-speed", second.plusMillis(100), "0x123", 3),
                frame(vehicle, protocol, "late-rpm", second.plusMillis(800), "0x124", 52)));
        var corrected = signals.query(OWNER, "vehicleControlUnit", query);
        assertEquals(3, corrected.total());
        assertEquals(40, value(corrected.rows().get(1), "车速"));
        assertEquals(52, value(corrected.rows().get(1), "转速"));
        assertEquals(0, archive.runDue(sweep));
        db.update("UPDATE gb2_can_second SET updated_at=? WHERE sample_second=?",
                Timestamp.from(sweep.minusSeconds(600)), second.getEpochSecond());
        assertEquals(1, archive.runDue(sweep));
        assertEquals(1, rows(db));
        assertEquals(corrected, signals.query(OWNER, "vehicleControlUnit", query));
    }

    @Test
    void movesProductionStyleRawFramesAndLegacySignalsWithoutBreakingHistoryOrRetries() {
        var db = new JdbcTemplate(source);
        String vehicle = fleet.createVehicle(OWNER, new CreateVehicleBo("VIN-MIGRATION", "SIM-MIGRATION", "纯电动")).id();
        String protocol = String.valueOf(protocols.save(OWNER, "version", null,
                new RecordChangeBo(0, Map.of("协议名称", "SECONDS", "协议版本", "V1", "适用范围", "SIMULATION_ONLY"))).get("_id"));
        rule("整车控制器", "车速", "0x123");
        rule("动力电池", "电压", "0x125");
        Instant minute = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(720);
        Instant second = minute.plusSeconds(2);
        var first = frame(vehicle, protocol, "NOT-PILOT-1", second.plusMillis(55), "0x123", 40);
        var secondFrame = frame(vehicle, protocol, "NOT-PILOT-2", second.plusMillis(73), "0x125", 24);
        assertEquals(2, signals.ingestAt(OWNER, List.of(first, secondFrame), minute.plusSeconds(7)));
        for (String[] fact : List.of(new String[]{"vehicleControlUnit", "older-speed", "{\"车速\":39,\"转速\":100}"},
                new String[]{"PowerBattery", "older-battery", "{\"电流\":12}"})) {
            db.update("INSERT INTO gb2_signal_fact(tenant_id,dept_id,vehicle_id,event_key,system_name,recorded_at,source,values_json)"
                            + " VALUES('a',1,?,?,?,?,'SIMULATION',?)", vehicle, fact[1], fact[0], Timestamp.from(second.minusSeconds(1)), fact[2]);
            db.update("INSERT INTO gb2_signal_legacy_second VALUES ('a',1,?,?,?)",
                    fact[0], second.minusSeconds(1).getEpochSecond(), vehicle);
        }

        var filter = Map.of("vehicleId", vehicle, "protocolId", protocol, "from", minute.toString(),
                "to", minute.plusSeconds(60).toString());
        var raw = new BusinessQueryBo(1, 20, filter);
        var beforeRaw = signals.receptions(OWNER, raw);
        var beforeVcu = signals.query(OWNER, "vehicleControlUnit", raw);
        var beforeBattery = signals.query(OWNER, "PowerBattery", raw);
        assertEquals(2, beforeRaw.total());
        assertEquals(2, beforeVcu.total());
        assertEquals(2, beforeBattery.total());
        var maintenance = new CanArchiveMaintenance(new CanArchiveMapper(source), new SignalMapper(source),
                rawArchive, pipeline, true, true);
        assertEquals(0, maintenance.archiveFrames(minute.plusSeconds(659)));
        storage.unavailable = true;
        assertEquals(0, maintenance.archiveFrames(minute.plusSeconds(660)));
        assertEquals(2, db.queryForObject("SELECT COUNT(*) FROM gb2_can_frame", Integer.class));
        storage.unavailable = false;
        var segment = rawArchive.archive(OWNER, vehicle, protocol, minute);
        assertEquals(2, segment.frames());
        String oldKey = "prod/telemetry-can/v1/legacy-segment.json.zst";
        storage.objects.put(oldKey, storage.objects.remove(segment.key()));
        db.update("UPDATE gb2_can_archive SET object_key=? WHERE vehicle_id=?", oldKey, vehicle);
        assertEquals(oldKey, rawArchive.archive(OWNER, vehicle, protocol, minute).key());
        assertEquals(beforeRaw, rawArchive.history(OWNER, raw));
        assertThrows(BusinessFault.class, () -> rawArchive.prunePilot(OWNER, vehicle, protocol, minute));

        storage.unavailable = true;
        assertThrows(IllegalStateException.class, () -> pipeline.archiveLegacy(OWNER, "vehicleControlUnit", vehicle, minute, true));
        assertEquals(2, db.queryForObject("SELECT COUNT(*) FROM gb2_signal_fact", Integer.class));
        storage.unavailable = false;
        assertEquals(2, maintenance.archiveLegacyFacts(Instant.now()));
        assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM gb2_signal_fact", Integer.class));
        assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM gb2_signal_legacy_second", Integer.class));
        Instant old = minute.minusSeconds(3600).plusSeconds(12);
        assertEquals(1, signals.ingestAt(OWNER,
                List.of(frame(vehicle, protocol, "OLD-BACKLOG", old, "0x123", 32)), old));
        assertEquals(2, maintenance.archiveFrames(minute.plusSeconds(660)));
        assertEquals(0, rawArchive.pruneVerified(OWNER, vehicle, protocol, minute));
        assertEquals(List.of("OLD-BACKLOG"), db.queryForList("SELECT event_key FROM gb2_can_frame", String.class));
        assertEquals(2, db.queryForObject("SELECT COUNT(*) FROM gb2_can_archived_event", Integer.class));
        assertEquals(1, maintenance.archiveFrames(minute.plusSeconds(660)));
        assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM gb2_can_frame", Integer.class));
        assertEquals(beforeRaw, rawArchive.history(OWNER, raw));
        var exact = new BusinessQueryBo(1, 1, Map.of("vehicleId", vehicle, "protocolId", protocol, "eventKey", "NOT-PILOT-1"));
        assertEquals(1, signals.receptions(OWNER, exact).total());
        assertEquals(beforeRaw.rows().getFirst(), signals.receptions(OWNER, exact).rows().getFirst());
        assertEquals(0, signals.receptions(OTHER, exact).total());
        assertEquals(beforeVcu, signals.query(OWNER, "vehicleControlUnit", raw));
        assertEquals(beforeBattery, signals.query(OWNER, "PowerBattery", raw));
        assertEquals(0, rawArchive.history(OTHER, raw).total());

        assertEquals(0, signals.ingest(OWNER, List.of(first, secondFrame)));
        var conflicting = frame(vehicle, protocol, "NOT-PILOT-1", first.recordedAt(), "0x123", 41);
        assertThrows(BusinessFault.class, () -> signals.ingest(OWNER, List.of(conflicting)));
        assertEquals(0, db.queryForObject("SELECT COUNT(*) FROM gb2_can_frame", Integer.class));

        var late = frame(vehicle, protocol, "LATE-3", second.plusMillis(84), "0x123", 42);
        assertEquals(1, signals.ingestAt(OWNER, List.of(late), minute.plusSeconds(8)));
        assertThrows(BusinessFault.class, () -> rawArchive.pruneVerified(OWNER, vehicle, protocol, minute));
        assertEquals(3, rawArchive.archive(OWNER, vehicle, protocol, minute).frames());
        assertEquals(1, rawArchive.pruneVerified(OWNER, vehicle, protocol, minute));
        assertEquals(3, rawArchive.history(OWNER, raw).total());
    }

    private int rows(JdbcTemplate db) {
        return db.queryForObject("SELECT count(*) FROM gb2_can_second", Integer.class);
    }

    private int value(Map<String, Object> row, String key) {
        return new BigDecimal(row.get(key).toString()).intValueExact();
    }

    private CanFrameBo frame(String vehicle, String protocol, String event, Instant at, String canId, int data) {
        return new CanFrameBo(event, vehicle, protocol, at, canId, false, "%02X00000000000000".formatted(data),
                "SIMULATION", null, "CAN1");
    }

    private void rule(String system, String field, String canId) {
        var values = new LinkedHashMap<String, Object>();
        values.put("协议名称", "SECONDS"); values.put("协议版本", "V1"); values.put("系统", "新能源控制系统");
        values.put("子系统", system); values.put("零部件", "控制器"); values.put("报文描述", field);
        values.put("报文名称", field); values.put("CAN ID", canId); values.put("通道号", "CAN1");
        values.put("Signal", field); values.put("起始位", 0); values.put("位长", 8);
        values.put("分辨率", "1"); values.put("偏移量", 0);
        protocols.save(OWNER, "resolution", null, new RecordChangeBo(0, values));
    }
}
