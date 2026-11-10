package com.wisdommotor.gbos.mapper.business.monitoring;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.util.*;

import javax.sql.DataSource;

/** 用户收藏与分组持久化，范围包含用户ID，避免同组织用户偏好互相覆盖。 */
@Repository
public class MonitoringMapper {
    private final NamedParameterJdbcTemplate jdbc;

    /** 复用应用事务连接池。 */
    public MonitoringMapper(DataSource dataSource) {
        jdbc = new NamedParameterJdbcTemplate(dataSource);
    }

    /** 一次读取当前用户车辆偏好，供车辆树合并。 */
    public List<Map<String, Object>> preferences(String tenant, Long dept, Long user) {
        return jdbc.queryForList(
                "SELECT vehicle_id,favorite,group_name FROM gb2_user_vehicle WHERE"
                        + " tenant_id=:tenant AND dept_id=:dept AND user_id=:user",
                args(tenant, dept, user));
    }

    /** 在资产行锁下更新或创建偏好，避免无界锁和跨用户更新。 */
    public void save(
            String tenant, Long dept, Long user, String vehicle, boolean favorite, String group) {
        var args =
                args(tenant, dept, user)
                        .addValue("vehicle", vehicle)
                        .addValue("favorite", favorite)
                        .addValue("group", group);
        int count =
                jdbc.update(
                        "UPDATE gb2_user_vehicle SET favorite=:favorite,group_name=:group WHERE"
                                + " tenant_id=:tenant AND dept_id=:dept AND user_id=:user AND"
                                + " vehicle_id=:vehicle",
                        args);
        if (count == 0)
            jdbc.update(
                    "INSERT INTO"
                        + " gb2_user_vehicle(tenant_id,dept_id,user_id,vehicle_id,favorite,group_name)"
                        + " VALUES(:tenant,:dept,:user,:vehicle,:favorite,:group)",
                    args);
    }

    /** 当前用户没有已保存习惯时由服务提供缺省值。 */
    public Map<String, Object> habit(String tenant, Long dept, Long user) {
        var rows =
                jdbc.queryForList(
                        "SELECT position_refresh AS positionRefresh,alarm_refresh AS"
                            + " alarmRefresh,vehicle_display AS vehicleDisplay,map_provider AS"
                            + " mapProvider FROM gb2_user_habit WHERE tenant_id=:tenant AND"
                            + " dept_id=:dept AND user_id=:user",
                        args(tenant, dept, user));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 数据库原子更新仅覆盖当前用户，避免并发首次保存竞争。 */
    public void saveHabit(
            String tenant,
            Long dept,
            Long user,
            int position,
            int alarm,
            String display,
            String provider) {
        var parameters =
                args(tenant, dept, user)
                        .addValue("position", position)
                        .addValue("alarm", alarm)
                        .addValue("display", display)
                        .addValue("provider", provider);
        jdbc.update(
                "INSERT INTO"
                    + " gb2_user_habit(tenant_id,dept_id,user_id,position_refresh,alarm_refresh,vehicle_display,map_provider)"
                    + " VALUES(:tenant,:dept,:user,:position,:alarm,:display,:provider) ON"
                    + " DUPLICATE KEY UPDATE"
                    + " position_refresh=:position,alarm_refresh=:alarm,vehicle_display=:display,map_provider=:provider",
                parameters);
    }

    /** 只构造可信主体字段。 */
    private MapSqlParameterSource args(String tenant, Long dept, Long user) {
        return new MapSqlParameterSource("tenant", tenant)
                .addValue("dept", dept)
                .addValue("user", user);
    }
}
