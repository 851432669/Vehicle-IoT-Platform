package com.wisdommotor.gbos.mapper.business.rule;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.util.*;

import javax.sql.DataSource;

/** 规则执行SQL，状态由已锁定的车辆串行更新，不使用进程全局锁。 */
@Repository
public class RuleRuntimeMapper {
    private final NamedParameterJdbcTemplate jdbc;

    /** 使用与遥测事实相同的事务连接。 */
    public RuleRuntimeMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    public boolean hasRules(String tenant, Long dept) {
        String scoped = " WHERE tenant_id=:tenant AND dept_id=:dept";
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM gb2_platform_rule" + scoped + ")"
                        + " OR EXISTS(SELECT 1 FROM gb2_fence" + scoped + ")",
                new MapSqlParameterSource("tenant", tenant).addValue("dept", dept), Boolean.class));
    }

    /** 一次读取当前车辆明确分配的平台或围栏规则，不把未分配策略全局启用。 */
    public List<Map<String, Object>> rules(String tenant, Long dept, String vehicle) {
        String assigned =
                " WHERE tenant_id=:tenant AND dept_id=:dept AND"
                    + " JSON_CONTAINS(JSON_EXTRACT(values_json,'$.\"vehicleIds\"'),JSON_QUOTE(:vehicle))";
        return jdbc.queryForList(
                "SELECT id,kind,values_json,'PLATFORM' AS category FROM gb2_platform_rule"
                        + assigned
                        + " UNION ALL SELECT id,kind,values_json,'FENCE' AS category FROM gb2_fence"
                        + assigned,
                scope(tenant, dept, vehicle));
    }

    /** 当前车全部运行状态一次读取，避免每个定位点重复加载规则。 */
    public List<Map<String, Object>> states(String tenant, Long dept, String vehicle) {
        return jdbc.queryForList(
                "SELECT rule_id,state_json FROM gb2_rule_runtime WHERE tenant_id=:tenant AND"
                        + " dept_id=:dept AND vehicle_id=:vehicle",
                scope(tenant, dept, vehicle));
    }

    /** 每批只更新各规则最终状态；行锁属于车辆维度，可跨车辆并行。 */
    public void save(String tenant, Long dept, String vehicle, Map<String, String> states) {
        var batch =
                states.entrySet().stream()
                        .map(
                                entry ->
                                        scope(tenant, dept, vehicle)
                                                .addValue("rule", entry.getKey())
                                                .addValue("state", entry.getValue()))
                        .toArray(MapSqlParameterSource[]::new);
        if (batch.length > 0)
            jdbc.batchUpdate(
                    "INSERT INTO gb2_rule_runtime(tenant_id,dept_id,vehicle_id,rule_id,state_json)"
                            + " VALUES(:tenant,:dept,:vehicle,:rule,:state) ON DUPLICATE KEY UPDATE"
                            + " state_json=VALUES(state_json)",
                    batch);
    }

    /** 规则与状态始终限制在可信组织范围。 */
    private MapSqlParameterSource scope(String tenant, Long dept, String vehicle) {
        return new MapSqlParameterSource("tenant", tenant)
                .addValue("dept", dept)
                .addValue("vehicle", vehicle);
    }
}
