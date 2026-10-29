package org.dromara.gbos2;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import static org.junit.jupiter.api.Assertions.*;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.context.annotation.*;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.jdbc.datasource.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.mybatis.spring.SqlSessionFactoryBean;
import org.dromara.gbos2.mapper.AlarmMapper;
import org.dromara.gbos2.service.*;
import org.dromara.gbos2.domain.*;
import org.dromara.gbos2.domain.bo.HandleAlarmBo;
import org.springframework.beans.factory.annotation.Autowired;
import javax.sql.DataSource;
/** 使用独立内存数据库验证SQL租户谓词、并发及事务回滚。 */
@Tag("dev") @ExtendWith(SpringExtension.class) @ContextConfiguration(classes=AlarmTransactionTest.Config.class)
class AlarmTransactionTest {
    @Configuration @EnableTransactionManagement
    static class Config {
        /** 测试数据库只在进程内存在，不使用应用运行凭据。 */
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:alarm;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean DataSourceTransactionManager transactionManager(DataSource ds){return new DataSourceTransactionManager(ds);}
        @Bean AlarmMapper mapper(DataSource ds) throws Exception {
            SqlSessionFactoryBean factory=new SqlSessionFactoryBean();factory.setDataSource(ds);
            org.apache.ibatis.session.Configuration cfg=new org.apache.ibatis.session.Configuration();cfg.setMapUnderscoreToCamelCase(true);factory.setConfiguration(cfg);
            org.apache.ibatis.session.SqlSessionFactory sessions=factory.getObject();sessions.getConfiguration().addMapper(AlarmMapper.class);
            return new org.mybatis.spring.SqlSessionTemplate(sessions).getMapper(AlarmMapper.class);
        }
        @Bean AlarmService service(AlarmMapper mapper){return new AlarmService(mapper);}
    }
    @Autowired DataSource ds;
    @Autowired AlarmService service;
    JdbcTemplate jdbc;
    private final RequestIdentity identity=new RequestIdentity("tenant-a",1L,99L);
    /** 每个用例重新创建合成数据，保证并发版本和历史断言互不污染。 */
    @BeforeEach void init(){
        jdbc=new JdbcTemplate(ds);jdbc.execute("DROP ALL OBJECTS");
        jdbc.execute("CREATE TABLE gb2_alarm(id varchar(36) primary key,tenant_id varchar(20),dept_id bigint,vehicle_id varchar(36),event_state varchar(20),handle_state varchar(24),version bigint,started_at timestamp,ended_at timestamp)");
        jdbc.execute("CREATE TABLE gb2_alarm_handling(id varchar(36) primary key,tenant_id varchar(20),alarm_id varchar(36),user_id bigint,target_state varchar(24),reason varchar(1000),handled_at timestamp)");
        jdbc.update("INSERT INTO gb2_alarm VALUES('a','tenant-a',1,'v','ENDED','UNPROCESSED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
    }
    /** 修改处置保留已恢复事件，并追加一次历史。 */
    @Test void updateAndAudit(){
        var result=service.handle(identity,"a",new HandleAlarmBo(0L,Alarm.Handling.PROCESSING,"认领"));
        assertEquals(1,result.version());assertEquals("ENDED",result.eventState());
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM gb2_alarm_handling",Integer.class));
    }
    /** 同一ID跨租户与跨组织均不能读取。 */
    @Test void isolate(){
        assertThrows(BusinessFault.class,()->service.detail(new RequestIdentity("tenant-b",1L,99L),"a"));
        assertThrows(BusinessFault.class,()->service.detail(new RequestIdentity("tenant-a",2L,99L),"a"));
    }
    /** 重放旧版本不会重复创建处置记录。 */
    @Test void optimisticConflict(){
        service.handle(identity,"a",new HandleAlarmBo(0L,Alarm.Handling.PROCESSING,"认领"));
        assertThrows(BusinessFault.class,()->service.handle(identity,"a",new HandleAlarmBo(0L,Alarm.Handling.PROCESSING,"重复")));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM gb2_alarm_handling",Integer.class));
    }
    /** 历史写入失败必须回滚此前CAS，验证实际事务而非仅验证注解。 */
    @Test void auditFailureRollsBack(){
        assertThrows(RuntimeException.class,()->service.handle(identity,"a",new HandleAlarmBo(0L,Alarm.Handling.PROCESSING,"中".repeat(1001))));
        assertEquals(0,service.detail(identity,"a").version());
        assertEquals(Alarm.Handling.UNPROCESSED,service.detail(identity,"a").handleState());
    }
}
