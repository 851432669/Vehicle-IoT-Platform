package com.wisdommotor.gbos.mapper.business.alarm;

import org.apache.ibatis.annotations.*;
import com.wisdommotor.gbos.domain.business.alarm.AlarmRow;

import java.time.Instant;
import java.util.List;

/** 所有报警读写显式约束租户与组织，避免依赖页面筛选授权。 */
@Mapper
public interface AlarmMapper {
    /** 读取本组织可访问的报警，附带车辆车牌用于展示。 */
    @Select(
            "SELECT"
                + " a.id,a.tenant_id,a.dept_id,a.vehicle_id,a.event_state,a.handle_state,a.version,a.started_at,a.ended_at,v.plate_no"
                + " FROM gb2_alarm a LEFT JOIN gb2_vehicle v ON v.tenant_id=a.tenant_id AND"
                + " v.id=a.vehicle_id AND v.dept_id=a.dept_id WHERE a.id=#{id} AND"
                + " a.tenant_id=#{tenant} AND a.dept_id=#{dept}")
    AlarmRow find(@Param("tenant") String tenant, @Param("dept") Long dept, @Param("id") String id);

    /** 列表和总数使用同一筛选谓词，按开始时间倒序分页。 */
    @Select({
        "<script>SELECT"
            + " a.id,a.tenant_id,a.dept_id,a.vehicle_id,a.event_state,a.handle_state,a.version,a.started_at,a.ended_at,v.plate_no"
            + " FROM gb2_alarm a LEFT JOIN gb2_vehicle v ON v.tenant_id=a.tenant_id AND"
            + " v.id=a.vehicle_id AND v.dept_id=a.dept_id WHERE a.tenant_id=#{tenant} AND"
            + " a.dept_id=#{dept}",
        "<if test='vehicle != null and vehicle != &quot;&quot;'> AND a.vehicle_id=#{vehicle}</if>",
        "<if test='handle != null and handle != &quot;&quot;'> AND a.handle_state=#{handle}</if>",
        "<if test='from != null'> AND a.started_at &gt;= #{from}</if>",
        "<if test='to != null'> AND a.started_at &lt;= #{to}</if>",
        "ORDER BY a.started_at DESC, a.id LIMIT #{limit} OFFSET #{offset}</script>"
    })
    List<AlarmRow> search(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("vehicle") String vehicle,
            @Param("handle") String handle,
            @Param("from") Instant from,
            @Param("to") Instant to,
            @Param("limit") int limit,
            @Param("offset") long offset);

    /** 总数与分页数据保持相同筛选条件。 */
    @Select({
        "<script>SELECT count(*) FROM gb2_alarm a WHERE a.tenant_id=#{tenant} AND"
                + " a.dept_id=#{dept}",
        "<if test='vehicle != null and vehicle != &quot;&quot;'> AND a.vehicle_id=#{vehicle}</if>",
        "<if test='handle != null and handle != &quot;&quot;'> AND a.handle_state=#{handle}</if>",
        "<if test='from != null'> AND a.started_at &gt;= #{from}</if>",
        "<if test='to != null'> AND a.started_at &lt;= #{to}</if></script>"
    })
    long searchCount(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("vehicle") String vehicle,
            @Param("handle") String handle,
            @Param("from") Instant from,
            @Param("to") Instant to);

    /** 乐观更新仅修改处置维度，保持事件恢复状态。 */
    @Update(
            "UPDATE gb2_alarm SET"
                + " handle_state=#{target},handling_method=#{method},version=version+1 WHERE"
                + " tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id} AND version=#{version}")
    int updateHandling(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("id") String id,
            @Param("version") long version,
            @Param("target") String target,
            @Param("method") String method);

    /** 追加处理历史，与报警更新在同一事务提交。 */
    @Insert(
            "INSERT INTO"
                + " gb2_alarm_handling(id,tenant_id,alarm_id,user_id,target_state,reason,handled_at)"
                + " VALUES(#{id},#{tenant},#{alarm},#{user},#{target},#{reason},#{time})")
    void append(
            @Param("id") String id,
            @Param("tenant") String tenant,
            @Param("alarm") String alarm,
            @Param("user") Long user,
            @Param("target") String target,
            @Param("reason") String reason,
            @Param("time") Instant time);
}
