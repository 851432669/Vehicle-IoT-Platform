package com.wisdommotor.gbos.system.account;

import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.Configuration;
import org.apache.ibatis.session.SqlSessionFactory;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import com.wisdommotor.gbos.mapper.system.account.SysUserMapper;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;

/** 真实执行账号 Mapper 的行锁 SQL，验证提交前互斥及租户边界。 */
@Tag("dev")
class AccountLockTest {
    private SqlSessionFactory factory;

    /** 每个用例独立建库，不访问运行中的业务数据库。 */
    @BeforeEach
    void prepare() throws Exception {
        var source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=2000");
        try (var connection = source.getConnection(); var statement = connection.createStatement()) {
            statement.execute("CREATE TABLE sys_user(user_id bigint primary key, tenant_id varchar(20), del_flag char(1))");
            statement.execute("INSERT INTO sys_user VALUES(10,'tenant-a','0'),(11,'tenant-b','0'),(12,'tenant-a','2')");
        }
        var configuration = new Configuration(new Environment("test", new JdbcTransactionFactory(), source));
        configuration.addMapper(SysUserMapper.class);
        factory = new SqlSessionFactoryBuilder().build(configuration);
    }

    /** 另一租户和已删除账号不能成为加锁并修改关联的目标。 */
    @Test
    void respectsTenantAndDeletedRows() {
        try (var session = factory.openSession()) {
            var mapper = session.getMapper(SysUserMapper.class);
            assertEquals(10L, mapper.lockAccount("tenant-a", 10L));
            assertNull(mapper.lockAccount("tenant-b", 10L));
            assertNull(mapper.lockAccount("tenant-a", 12L));
        }
    }

    /** 两个修改同一账号的事务按提交顺序获得锁。 */
    @Test
    void concurrentTransactionWaitsForCommit() throws Exception {
        var executor = Executors.newSingleThreadExecutor();
        try (var first = factory.openSession()) {
            assertEquals(10L, first.getMapper(SysUserMapper.class).lockAccount("tenant-a", 10L));
            var entered = new CountDownLatch(1);
            var waiting = executor.submit(() -> {
                try (var second = factory.openSession()) {
                    entered.countDown();
                    Long id = second.getMapper(SysUserMapper.class).lockAccount("tenant-a", 10L);
                    second.commit(true);
                    return id;
                }
            });
            assertTrue(entered.await(1, TimeUnit.SECONDS));
            assertThrows(TimeoutException.class, () -> waiting.get(150, TimeUnit.MILLISECONDS));
            first.commit(true);
            assertEquals(10L, waiting.get(2, TimeUnit.SECONDS));
        } finally {
            executor.shutdownNow();
        }
    }
}
