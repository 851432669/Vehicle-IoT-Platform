package org.dromara.gbos2.mapper;
import org.apache.ibatis.annotations.*;
import org.dromara.gbos2.domain.Alarm;
import java.time.Instant;
/** 所有报警读写显式约束租户与组织，避免依赖页面筛选授权。 */
@Mapper
public interface AlarmMapper {
    /** 读取本组织可访问的报警。 */
    @Select("SELECT id,tenant_id,dept_id,vehicle_id,event_state,handle_state,version,started_at,ended_at FROM gb2_alarm WHERE id=#{id} AND tenant_id=#{tenant} AND dept_id=#{dept}")
    Alarm find(@Param("tenant") String tenant,@Param("dept") Long dept,@Param("id") String id);
    /** 乐观更新仅修改处置维度，保持事件恢复状态。 */
    @Update("UPDATE gb2_alarm SET handle_state=#{target},version=version+1 WHERE tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id} AND version=#{version}")
    int updateHandling(@Param("tenant") String tenant,@Param("dept") Long dept,@Param("id") String id,@Param("version") long version,@Param("target") String target);
    /** 追加处理历史，与报警更新在同一事务提交。 */
    @Insert("INSERT INTO gb2_alarm_handling(id,tenant_id,alarm_id,user_id,target_state,reason,handled_at) VALUES(#{id},#{tenant},#{alarm},#{user},#{target},#{reason},#{time})")
    void append(@Param("id") String id,@Param("tenant") String tenant,@Param("alarm") String alarm,@Param("user") Long user,@Param("target") String target,@Param("reason") String reason,@Param("time") Instant time);
}
