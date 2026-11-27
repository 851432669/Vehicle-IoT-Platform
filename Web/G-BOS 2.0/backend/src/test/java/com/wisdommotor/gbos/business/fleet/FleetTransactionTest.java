package com.wisdommotor.gbos.business.fleet;

import com.wisdommotor.gbos.mapper.business.telemetry.CanReceptionMapper;
import com.wisdommotor.gbos.domain.business.fleet.bo.BindTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.CreateVehicleBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.ImportVehiclesBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.UpdateTerminalBo;
import com.wisdommotor.gbos.domain.business.fleet.bo.UpdateVehicleBo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static org.junit.jupiter.api.Assertions.*;

import com.wisdommotor.gbos.mapper.business.fleet.FleetMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mybatis.spring.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import java.time.Instant;
import java.util.concurrent.*;

import javax.sql.DataSource;

/** 实际执行迁移SQL并验证范围隔离与并发绑定，不依赖生产数据库。 */
@Tag("dev")
@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes = FleetTransactionTest.Config.class)
class FleetTransactionTest {
    @Configuration
    @EnableTransactionManagement
    static class Config {
        @Bean
        DataSource dataSource() {
            return new DriverManagerDataSource(
                    "jdbc:h2:mem:fleet;MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        }

        @Bean
        DataSourceTransactionManager transactionManager(DataSource ds) {
            return new DataSourceTransactionManager(ds);
        }

        @Bean
        FleetMapper mapper(DataSource ds) throws Exception {
            SqlSessionFactoryBean factory = new SqlSessionFactoryBean();
            factory.setDataSource(ds);
            org.apache.ibatis.session.Configuration cfg =
                    new org.apache.ibatis.session.Configuration();
            cfg.setMapUnderscoreToCamelCase(true);
            factory.setConfiguration(cfg);
            var sessions = factory.getObject();
            sessions.getConfiguration().addMapper(FleetMapper.class);
            return new SqlSessionTemplate(sessions).getMapper(FleetMapper.class);
        }

        @Bean
        FleetService service(FleetMapper mapper, DataSource source) {
            return new FleetService(mapper, new CanReceptionMapper(source));
        }
    }

    @Autowired DataSource ds;
    @Autowired FleetService service;
    private final RequestIdentity a = new RequestIdentity("a", 1L, 1L),
            b = new RequestIdentity("b", 1L, 2L);

    /** 每次使用交付的真实迁移脚本创建测试表，避免测试schema与实现漂移。 */
    @BeforeEach
    void init() {
        new JdbcTemplate(ds).execute("DROP ALL OBJECTS");
        new ResourceDatabasePopulator(
                        new ClassPathResource("db/migration/V001__alarm.sql"),
                        new ClassPathResource("db/migration/V002__fleet.sql"),
                        new ClassPathResource("db/migration/V003__vehicle_audit.sql"),
                        new ClassPathResource("db/migration/V004__terminal_audit.sql"),
                        new ClassPathResource("db/migration/V005__query_indexes.sql"),
                        new ClassPathResource("db/migration/V006__business_records.sql"),
                        new ClassPathResource("db/migration/V007__telemetry.sql"),
                        new ClassPathResource("db/migration/V008__operation_log.sql"),
                        new ClassPathResource("db/migration/V009__alarm_detail.sql"),
                        new ClassPathResource("db/migration/V010__command_outbox.sql"),
                        new ClassPathResource("db/migration/V011__media.sql"),
                        new ClassPathResource("db/migration/V013__signal_facts.sql"),
                        new ClassPathResource("db/migration/V014__rule_runtime.sql"))
                .execute(ds);
    }

    /** 同VIN可以在不同租户独立存在；列表与总数不能泄露其他租户。 */
    @Test
    void scopeAndUnique() {
        service.createVehicle(a, new CreateVehicleBo("SYNTHETIC-VIN", "TEST-A", "electric"));
        service.createVehicle(b, new CreateVehicleBo("SYNTHETIC-VIN", "TEST-B", "electric"));
        assertEquals(1, service.search(a, 1, 20, "", "").total());
        assertEquals("TEST-A", service.search(a, 1, 20, "", "").rows().getFirst().plateNo());
        assertThrows(
                RuntimeException.class,
                () ->
                        service.createVehicle(
                                a, new CreateVehicleBo("SYNTHETIC-VIN", "DUP", "electric")));
        assertThrows(BusinessFault.class, () -> service.search(a, 0, 20, "", ""));
    }

    /** 设备已经绑定时不得覆盖旧历史；跨租户资源不能被绑定。 */
    @Test
    void bindingAndIsolation() {
        String v = service.createVehicle(a, new CreateVehicleBo("V1", "P1", "electric")).id();
        String t = service.createTerminal(a, new CreateTerminalBo("T1", "standard-v1")).id();
        BindTerminalBo input = new BindTerminalBo(v, t, Instant.EPOCH);
        assertNotNull(service.bind(a, input));
        assertThrows(BusinessFault.class, () -> service.bind(a, input));
        assertThrows(BusinessFault.class, () -> service.bind(b, input));
        assertEquals(
                1,
                new JdbcTemplate(ds)
                        .queryForObject("SELECT count(*) FROM gb2_binding", Integer.class));
    }

    /** 两个并发请求竞争同一终端，行锁保证至多一个建立有效绑定。 */
    @Test
    void concurrentBinding() throws Exception {
        String v = service.createVehicle(a, new CreateVehicleBo("V1", "P1", "electric")).id();
        String t = service.createTerminal(a, new CreateTerminalBo("T1", "standard-v1")).id();
        CountDownLatch start = new CountDownLatch(1);
        Callable<Boolean> task =
                () -> {
                    start.await();
                    return attemptBinding(new BindTerminalBo(v, t, Instant.EPOCH));
                };
        try (var pool = Executors.newFixedThreadPool(2)) {
            Future<Boolean> one = pool.submit(task), two = pool.submit(task);
            start.countDown();
            assertNotEquals(one.get(10, TimeUnit.SECONDS), two.get(10, TimeUnit.SECONDS));
        }
        assertEquals(
                1,
                new JdbcTemplate(ds)
                        .queryForObject("SELECT count(*) FROM gb2_binding", Integer.class));
    }

    /** 测试边界只捕获预期的业务竞争失败，其他异常继续导致测试失败。 */
    private boolean attemptBinding(BindTerminalBo input) {
        try {
            service.bind(a, input);
            return true;
        } catch (BusinessFault fault) {
            assertEquals("TERMINAL_ALREADY_BOUND", fault.code());
            return false;
        }
    }

    /** 关键词必须是字面子串，列表与总数筛选一致。 */
    @Test
    void filterLiteral() {
        service.createVehicle(a, new CreateVehicleBo("VIN%ONE", "沪A001", "electric"));
        service.createVehicle(a, new CreateVehicleBo("VIN_TWO", "沪A002", "hydrogen"));
        assertEquals(1, service.search(a, 1, 20, "%", "").total());
        assertEquals(1, service.search(a, 1, 20, "沪A", "electric").rows().size());
        assertEquals(0, service.search(b, 1, 20, "沪A", "").total());
    }

    /** 编辑保留前后快照，版本冲突不覆盖已保存内容。 */
    @Test
    void updateWithVersion() {
        var v = service.createVehicle(a, new CreateVehicleBo("V1", "P1", "electric"));
        var changed = service.update(a, v.id(), new UpdateVehicleBo(0L, "V2", "P2", "hydrogen"));
        assertEquals(1, changed.version());
        assertEquals("V2", service.detail(a, v.id()).vin());
        assertThrows(
                BusinessFault.class,
                () -> service.update(a, v.id(), new UpdateVehicleBo(0L, "V3", "P3", "electric")));
        assertEquals(
                3,
                new JdbcTemplate(ds)
                        .queryForObject("SELECT count(*) FROM gb2_vehicle_audit", Integer.class));
    }

    /** 删除确认以版本为依据，有任何历史引用则拒绝。 */
    @Test
    void deleteGuard() {
        var v = service.createVehicle(a, new CreateVehicleBo("V1", "P1", "electric"));
        assertThrows(BusinessFault.class, () -> service.delete(b, v.id(), 0));
        assertThrows(BusinessFault.class, () -> service.delete(a, v.id(), 9));
        String t = service.createTerminal(a, new CreateTerminalBo("T1", "v1")).id();
        service.bind(a, new BindTerminalBo(v.id(), t, Instant.EPOCH));
        assertThrows(BusinessFault.class, () -> service.delete(a, v.id(), 0));
        var free = service.createVehicle(a, new CreateVehicleBo("V2", "P2", "electric"));
        service.delete(a, free.id(), 0);
        assertThrows(BusinessFault.class, () -> service.detail(a, free.id()));
    }

    /** 任一行唯一键冲突会回滚之前插入行与审计，避免部分成功不自知。 */
    @Test
    void importAtomic() {
        service.createVehicle(a, new CreateVehicleBo("EXISTING", "P1", "electric"));
        var rows =
                java.util.List.of(
                        new CreateVehicleBo("NEW", "P2", "electric"),
                        new CreateVehicleBo("EXISTING", "P3", "electric"));
        assertThrows(
                RuntimeException.class,
                () -> service.importVehicles(a, new ImportVehiclesBo(rows)));
        assertEquals(1, service.search(a, 1, 20, "", "").total());
        assertEquals(
                1,
                new JdbcTemplate(ds)
                        .queryForObject("SELECT count(*) FROM gb2_vehicle_audit", Integer.class));
        assertEquals(
                2,
                service.importVehicles(
                                a,
                                new ImportVehiclesBo(
                                        java.util.List.of(
                                                new CreateVehicleBo("NEW1", "P2", "electric"),
                                                new CreateVehicleBo("NEW2", "P3", "electric"))))
                        .size());
    }

    /** 导出只返回同一筛选范围，不泄露其他租户。 */
    @Test
    void exportScoped() {
        service.createVehicle(a, new CreateVehicleBo("A", "P1", "electric"));
        service.createVehicle(b, new CreateVehicleBo("B", "P2", "electric"));
        assertEquals(1, service.exportVehicles(a, "", "electric").size());
        assertEquals("A", service.exportVehicles(a, "", "").getFirst().vin());
    }

    /** 终端列表字面筛选、版本编辑、引用保护删除与审计。 */
    @Test
    void terminalLifecycle() {
        var t = service.createTerminal(a, new CreateTerminalBo(" T%ONE ", " v1 "));
        assertEquals("T%ONE", service.terminalDetail(a, t.id()).terminalNo());
        service.createTerminal(a, new CreateTerminalBo("T_TWO", "v2"));
        assertEquals(1, service.searchTerminals(a, 1, 20, "%", "").total());
        assertEquals(1, service.searchTerminals(a, 1, 20, "T%", "v1").rows().size());
        assertEquals(0, service.searchTerminals(b, 1, 20, "T", "").total());
        var changed = service.updateTerminal(a, t.id(), new UpdateTerminalBo(0L, "T9", "v9"));
        assertEquals(1, changed.version());
        assertEquals("T9", service.terminalDetail(a, t.id()).terminalNo());
        assertThrows(
                BusinessFault.class,
                () -> service.updateTerminal(a, t.id(), new UpdateTerminalBo(0L, "T8", "v8")));
        var free = service.createTerminal(a, new CreateTerminalBo("T-FREE", "v1"));
        service.deleteTerminal(a, free.id(), 0);
        assertThrows(BusinessFault.class, () -> service.terminalDetail(a, free.id()));
        assertEquals(
                6,
                new JdbcTemplate(ds)
                        .queryForObject("SELECT count(*) FROM gb2_terminal_audit", Integer.class));
    }

    /** 有绑定历史的终端不能删除，跨租户终端的删除也被拒绝。 */
    @Test
    void terminalInUse() {
        var v = service.createVehicle(a, new CreateVehicleBo("V1", "P1", "electric"));
        var t = service.createTerminal(a, new CreateTerminalBo("T1", "v1"));
        service.bind(a, new BindTerminalBo(v.id(), t.id(), Instant.EPOCH));
        assertThrows(BusinessFault.class, () -> service.deleteTerminal(a, t.id(), 0));
        assertThrows(BusinessFault.class, () -> service.deleteTerminal(b, t.id(), 0));
        assertEquals(
                1,
                new JdbcTemplate(ds)
                        .queryForObject("SELECT count(*) FROM gb2_binding", Integer.class));
    }
}
