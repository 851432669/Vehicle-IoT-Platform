package com.wisdommotor.gbos.business.workflow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wisdommotor.gbos.config.business.CanArchiveConfiguration;
import com.wisdommotor.gbos.config.business.CanArchiveProperties;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.Change;
import com.wisdommotor.gbos.domain.business.telemetry.archive.CanSecond.Key;
import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanSecondMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.CanArchiveMapper;
import com.wisdommotor.gbos.mapper.business.telemetry.SignalMapper;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveStorage;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanArchiveService;
import org.mybatis.spring.SqlSessionFactoryBean;
import org.mybatis.spring.SqlSessionTemplate;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanSecondArchive;
import com.wisdommotor.gbos.service.business.telemetry.archive.CanSecondPipeline;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Path;
import java.sql.Timestamp;
import java.util.Arrays;
import java.util.Set;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public class CanSecondCosProbe {
    public static void main(String[] args) throws Exception {
        var json = new ObjectMapper().findAndRegisterModules();
        var config = json.readTree(Path.of(args[0]).toFile());
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("probe", Map.of(
                    "gbos.can-archive.enabled", "true",
                    "gbos.can-archive.region", config.required("region").asText(),
                    "gbos.can-archive.bucket", config.required("bucket").asText(),
                    "gbos.can-archive.secret-id", config.required("secret_id").asText(),
                    "gbos.can-archive.secret-key", config.required("secret_key").asText())));
            context.register(CanArchiveConfiguration.class);
            context.refresh();
            exercise(json, context.getBean(CanArchiveStorage.class));
        }
    }

    private static void exercise(ObjectMapper json, CanArchiveStorage store) throws Exception {
        var ds = new DriverManagerDataSource("jdbc:h2:mem:bucket;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        for (String file : List.of("V002__fleet", "V003__vehicle_audit", "V006__business_records",
                "V013__signal_facts", "V018__can_reception", "V020__can_archive", "V021__can_seconds",
                "V022__legacy_signal_seconds", "V023__can_archive_event_fingerprints")) {
            new ResourceDatabasePopulator(new ClassPathResource("db/migration/" + file + ".sql")).execute(ds);
        }
        var jdbc = new JdbcTemplate(ds);
        jdbc.execute("CREATE ALIAS JSON_EXTRACT FOR 'com.wisdommotor.gbos.business.workflow.CanSecondCosProbe.extract'");
        jdbc.execute("CREATE ALIAS JSON_UNQUOTE FOR 'com.wisdommotor.gbos.business.workflow.CanSecondCosProbe.unquote'");
        var who = new RequestIdentity("qa-" + UUID.randomUUID().toString().substring(0, 8), 100L, 1L);
        jdbc.update("INSERT INTO gb2_vehicle(id,tenant_id,dept_id,vin,plate_no,energy_type)"
                + " VALUES('sim-probe',?,100,'VIN-PROBE','SIM-PROBE','EV')", who.tenantId());
        var transactions = new DataSourceTransactionManager(ds);
        var tx = new TransactionTemplate(transactions);
        var mapper = new CanSecondMapper(ds);
        var archive = new CanSecondArchive(mapper, store, json, transactions, true, 600, false);
        var beans = new StaticListableBeanFactory(Map.of("archive", archive));
        var factory = new SqlSessionFactoryBean();
        factory.setDataSource(ds);
        var session = factory.getObject();
        session.getConfiguration().setMapUnderscoreToCamelCase(true);
        session.getConfiguration().addMapper(FleetMapper.class);
        var reception = new CanReceptionMapper(ds, true);
        var fleet = new FleetService(new SqlSessionTemplate(session).getMapper(FleetMapper.class), reception);
        var documents = new BusinessDocuments(null, json);
        var pipeline = new CanSecondPipeline(mapper, new SignalMapper(ds), documents,
                json, beans.getBeanProvider(CanSecondArchive.class), fleet, reception, transactions, 600, "/tmp", 0);
        Instant minute = Instant.now().truncatedTo(ChronoUnit.MINUTES).minusSeconds(720);
        Instant captured = minute.plusSeconds(4);
        var vcu = new Key("sim-probe", "vehicleControlUnit", captured.getEpochSecond());
        var battery = new Key("sim-probe", "PowerBattery", captured.getEpochSecond());
        var motor = new Key("sim-probe", "DrivingMotor", captured.getEpochSecond());
        tx.executeWithoutResult(ignored -> pipeline.merge(who, List.of(
                new Change(vcu, captured.plusMillis(20), "s1", "SIMULATION", Map.of("车速", 40)),
                new Change(vcu, captured.plusMillis(500), "s2", "SIMULATION", Map.of("转速", 44)),
                new Change(battery, captured, "b1", "SIMULATION", Map.of("电压", 110)),
                new Change(motor, captured, "m1", "SIMULATION", Map.of("电流", 32)))));
        var window = new QueryWindow(minute, minute.plusSeconds(60));
        var query = new BusinessQueryBo(1, 50, Map.of("vehicleId", "sim-probe"));
        var systems = List.of(vcu.system(), battery.system(), motor.system());
        var expected = systems.stream().map(system -> pipeline.query(who, system, query, window)).toList();
        require(expected.stream().allMatch(page -> page.total() == 1 && page.rows().size() == 1), "hot rows");
        require(archive.runDue(minute.plusSeconds(659)) == 0, "retention before cutoff");
        require(archive.runDue(minute.plusSeconds(660)) == 0, "freshly received historical data is retained");
        jdbc.update("UPDATE gb2_can_second SET updated_at=?", Timestamp.from(minute.plusSeconds(60)));
        require(archive.runDue(minute.plusSeconds(660)) == 3, "published objects");
        require(jdbc.queryForObject("SELECT count(*) FROM gb2_can_second", Integer.class) == 0, "isolated cleanup");
        require(expected.equals(systems.stream().map(system -> pipeline.query(who, system, query, window)).toList()), "history parity");
        var rawArchive = new CanArchiveService(new CanArchiveMapper(ds), store, json, documents, transactions,
                new CanArchiveProperties(null, null, null, null, true), fleet, reception);
        var payload = new CanReceptionMapper.Payload("probe-protocol", 42, "CAN1", "00AB",
                "SIMULATION", captured, null);
        reception.insert(who, List.of(new CanReceptionMapper.RawFrame("sim-probe","manual-cutover",payload,
                captured.plusMillis(800), "[{\"name\":\"value\",\"raw\":171,\"value\":171}]")));
        var rawQuery = new BusinessQueryBo(1, 1, Map.of("vehicleId", "sim-probe", "protocolId", "probe-protocol",
                "from", minute.toString(), "to", minute.plusSeconds(60).toString(), "eventKey", "manual-cutover"));
        var segment = rawArchive.archive(who, "sim-probe", "probe-protocol", minute);
        var rawBefore = rawArchive.history(who, rawQuery);
        require(segment.frames() == 1 && rawArchive.pruneVerified(who, "sim-probe", "probe-protocol", minute) == 1,
                "verified raw cleanup");
        require(rawBefore.equals(rawArchive.eventReceipt(who, rawQuery)), "raw event history parity");
        byte[] stored = reception.archivedFingerprints(who, Set.of("sim-probe"), Set.of("manual-cutover"))
                .get("sim-probe").get("manual-cutover");
        require(Arrays.equals(payload.fingerprint(), stored), "raw replay fingerprint");

        jdbc.update("""
                INSERT INTO gb2_signal_fact(tenant_id,dept_id,vehicle_id,event_key,system_name,recorded_at,source,values_json)
                VALUES (?,100,'sim-probe','legacy-seconds','vehicleControlUnit',?,'SIMULATION','{"legacy_value":23}')
                """, who.tenantId(), Timestamp.from(captured.plusSeconds(2)));
        var legacyBefore = pipeline.query(who, vcu.system(), query, window);
        require(pipeline.archiveLegacy(who, vcu.system(), "sim-probe", minute, true).removedFacts() == 1, "legacy cleanup");
        require(legacyBefore.equals(pipeline.query(who, vcu.system(), query, window)), "legacy history parity");
        System.out.println("CAN_CUTOVER_COS_VERIFIED rawFrames=1 fingerprint=true legacyFacts=1 archivedHistoryParity=true");
        System.out.println("CAN_SECONDS_COS_VERIFIED scopes=3 sourceChanges=4 secondRows=3 hotRowsAfter=0 historyParity=true");
    }

    public static String extract(String value, String path) { return null; }
    public static String unquote(String value) { return value; }

    private static void require(boolean valid, String step) {
        if (!valid) throw new IllegalStateException("CAN probe failed: " + step);
    }
}
