package com.wisdommotor.gbos.business.alarm;

import com.wisdommotor.gbos.domain.business.alarm.Alarm;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.service.business.alarm.AlarmService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import static org.junit.jupiter.api.Assertions.*;

import com.wisdommotor.gbos.domain.business.alarm.bo.HandleAlarmBo;
import com.wisdommotor.gbos.mapper.business.alarm.AlarmMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mybatis.spring.SqlSessionFactoryBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import java.time.Instant;

import javax.sql.DataSource;

/** 使用独立内存数据库验证SQL租户谓词、并发及事务回滚。 */
@Tag("dev")
@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes = AlarmTransactionTest.Config.class)
class AlarmTransactionTest {
    @Configuration
    @EnableTransactionManagement
    static class Config {
        /** 测试数据库只在进程内存在，不使用应用运行凭据。 */
        @Bean
        DataSource dataSource() {
            return new DriverManagerDataSource(
                    "jdbc:h2:mem:alarm;MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        }

        @Bean
        DataSourceTransactionManager transactionManager(DataSource ds) {
            return new DataSourceTransactionManager(ds);
        }

        @Bean
        AlarmMapper mapper(DataSource ds) throws Exception {
            SqlSessionFactoryBean factory = new SqlSessionFactoryBean();
            factory.setDataSource(ds);
            org.apache.ibatis.session.Configuration cfg =
                    new org.apache.ibatis.session.Configuration();
            cfg.setMapUnderscoreToCamelCase(true);
            factory.setConfiguration(cfg);
            org.apache.ibatis.session.SqlSessionFactory sessions = factory.getObject();
            sessions.getConfiguration().addMapper(AlarmMapper.class);
            return new org.mybatis.spring.SqlSessionTemplate(sessions).getMapper(AlarmMapper.class);
        }

        @Bean
        AlarmService service(AlarmMapper mapper) {
            return new AlarmService(mapper);
        }
    }

    @Autowired DataSource ds;
    @Autowired AlarmService service;
    JdbcTemplate jdbc;
    private final RequestIdentity identity = new RequestIdentity("tenant-a", 1L, 99L);

    /** 每个用例重新创建合成数据，保证并发版本和历史断言互不污染。 */
    @BeforeEach
    void init() {
        jdbc = new JdbcTemplate(ds);
        jdbc.execute("DROP ALL OBJECTS");
        new org.springframework.jdbc.datasource.init.ResourceDatabasePopulator(
                        new org.springframework.core.io.ClassPathResource(
                                "db/migration/V001__alarm.sql"),
                        new org.springframework.core.io.ClassPathResource(
                                "db/migration/V002__fleet.sql"),
                        new org.springframework.core.io.ClassPathResource(
                                "db/migration/V009__alarm_detail.sql"))
                .execute(ds);
        jdbc.update("INSERT INTO gb2_vehicle VALUES('v','tenant-a',1,'VIN1','P1','electric',0)");
        jdbc.update(
                "INSERT INTO"
                    + " gb2_alarm(id,tenant_id,dept_id,vehicle_id,event_state,handle_state,version,started_at,ended_at)"
                    + " VALUES('a','tenant-a',1,'v','ENDED','UNPROCESSED',0,TIMESTAMP '2026-10-02"
                    + " 10:00:00',CURRENT_TIMESTAMP)");
    }

    /** 修改处置保留已恢复事件，并追加一次历史。 */
    @Test
    void updateAndAudit() {
        var result =
                service.handle(
                        identity, "a", new HandleAlarmBo(0L, Alarm.Handling.PROCESSING, "认领"));
        assertEquals(1, result.version());
        assertEquals("ENDED", result.eventState());
        assertEquals(
                1, jdbc.queryForObject("SELECT count(*) FROM gb2_alarm_handling", Integer.class));
    }

    /** 同一ID跨租户与跨组织均不能读取。 */
    @Test
    void isolate() {
        assertThrows(
                BusinessFault.class,
                () -> service.detail(new RequestIdentity("tenant-b", 1L, 99L), "a"));
        assertThrows(
                BusinessFault.class,
                () -> service.detail(new RequestIdentity("tenant-a", 2L, 99L), "a"));
    }

    /** 重放旧版本不会重复创建处置记录。 */
    @Test
    void optimisticConflict() {
        service.handle(identity, "a", new HandleAlarmBo(0L, Alarm.Handling.PROCESSING, "认领"));
        assertThrows(
                BusinessFault.class,
                () ->
                        service.handle(
                                identity,
                                "a",
                                new HandleAlarmBo(0L, Alarm.Handling.PROCESSING, "重复")));
        assertEquals(
                1, jdbc.queryForObject("SELECT count(*) FROM gb2_alarm_handling", Integer.class));
    }

    /** 历史写入失败必须回滚此前CAS，验证实际事务而非仅验证注解。 */
    @Test
    void auditFailureRollsBack() {
        assertThrows(
                RuntimeException.class,
                () ->
                        service.handle(
                                identity,
                                "a",
                                new HandleAlarmBo(
                                        0L, Alarm.Handling.PROCESSING, "中".repeat(1001))));
        assertEquals(0, service.detail(identity, "a").version());
        assertEquals(Alarm.Handling.UNPROCESSED, service.detail(identity, "a").handleState());
    }

    /** 列表按日期/车辆/处理状态筛选并附带车牌，范围外不可见。 */
    @Test
    void searchFilters() {
        jdbc.update(
                "INSERT INTO"
                    + " gb2_alarm(id,tenant_id,dept_id,vehicle_id,event_state,handle_state,version,started_at,ended_at)"
                    + " VALUES('b','tenant-a',1,'v2','ENDED','HANDLED',1,TIMESTAMP '2026-10-03"
                    + " 10:00:00',NULL)");
        jdbc.update(
                "INSERT INTO"
                    + " gb2_alarm(id,tenant_id,dept_id,vehicle_id,event_state,handle_state,version,started_at,ended_at)"
                    + " VALUES('c','tenant-a',1,'v','ACTIVE','UNPROCESSED',0,TIMESTAMP '2026-10-01"
                    + " 10:00:00',NULL)");
        var all = service.search(identity, 1, 20, "", null, null, null);
        assertEquals(3, all.total());
        assertEquals("b", all.rows().getFirst().id());
        assertEquals(2, service.search(identity, 1, 20, "v", null, null, null).total());
        assertEquals(
                "P1",
                service.search(identity, 1, 20, "v", null, null, null).rows().getFirst().plateNo());
        assertEquals(
                2,
                service.search(identity, 1, 20, "", Alarm.Handling.UNPROCESSED, null, null)
                        .total());
        assertEquals(
                2,
                service.search(
                                identity,
                                1,
                                20,
                                "",
                                null,
                                Instant.parse("2026-10-02T00:00:00Z"),
                                null)
                        .total());
        assertEquals(
                1,
                service.search(
                                identity,
                                1,
                                20,
                                "",
                                null,
                                null,
                                Instant.parse("2026-10-01T23:59:59Z"))
                        .total());
        assertEquals(
                0,
                service.search(
                                new RequestIdentity("tenant-b", 1L, 99L),
                                1,
                                20,
                                "",
                                null,
                                null,
                                null)
                        .total());
        assertThrows(
                BusinessFault.class,
                () ->
                        service.search(
                                identity,
                                1,
                                20,
                                "",
                                null,
                                Instant.parse("2026-10-03T00:00:00Z"),
                                Instant.parse("2026-10-01T00:00:00Z")));
        assertThrows(
                BusinessFault.class, () -> service.search(identity, 0, 20, "", null, null, null));
        assertEquals("P1", service.detail(identity, "a").plateNo());
    }

    /** 报警引用错误组织车辆时也不得泄露其他组织车牌。 */
    @Test
    void joinRespectsDepartment() {
        jdbc.update("UPDATE gb2_vehicle SET dept_id=2 WHERE id='v'");
        assertNull(service.detail(identity, "a").plateNo());
        assertNull(
                service.search(identity, 1, 20, "", null, null, null).rows().getFirst().plateNo());
    }

    /** 两个真实事务争抢同一读取版本，只能有一次状态变更及一次审计。 */
    @Test
    void concurrentHandlingHasSingleWinner() throws Exception {
        var start = new java.util.concurrent.CountDownLatch(1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            java.util.concurrent.Callable<Boolean> change =
                    () -> {
                        start.await();
                        try {
                            service.handle(
                                    identity,
                                    "a",
                                    new HandleAlarmBo(0L, Alarm.Handling.PROCESSING, "并发认领"));
                            return true;
                        } catch (BusinessFault fault) {
                            assertEquals("ALARM_VERSION_CONFLICT", fault.code());
                            return false;
                        }
                    };
            var first = pool.submit(change);
            var second = pool.submit(change);
            start.countDown();
            assertNotEquals(
                    first.get(10, java.util.concurrent.TimeUnit.SECONDS),
                    second.get(10, java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(1, service.detail(identity, "a").version());
            assertEquals(
                    1,
                    jdbc.queryForObject("SELECT count(*) FROM gb2_alarm_handling", Integer.class));
        } finally {
            pool.shutdownNow();
        }
    }
}
