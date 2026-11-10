package com.wisdommotor.gbos.mapper.business.protocol;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

import javax.sql.DataSource;

/** 协议与命令审计SQL，日志只能追加。 */
@Repository
public class ProtocolLogMapper {
    private final NamedParameterJdbcTemplate jdbc;

    /** 使用现有事务数据源。 */
    public ProtocolLogMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    /** 记录完整操作快照，和业务变更原子提交。 */
    public void append(
            String tenant,
            Long dept,
            Long user,
            String category,
            String resource,
            String action,
            String values) {
        jdbc.update(
                "INSERT INTO"
                    + " gb2_operation_log(id,tenant_id,dept_id,user_id,category,resource_id,action,occurred_at,values_json)"
                    + " VALUES(:id,:tenant,:dept,:user,:category,:resource,:action,:at,:values)",
                new MapSqlParameterSource("id", UUID.randomUUID().toString())
                        .addValue("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("user", user)
                        .addValue("category", category)
                        .addValue("resource", resource)
                        .addValue("action", action)
                        .addValue("at", Timestamp.from(Instant.now()))
                        .addValue("values", values));
    }

    /** 查询时间范围内日志，不读取其他组织操作。 */
    public List<Map<String, Object>> query(
            String tenant,
            Long dept,
            String category,
            Instant from,
            Instant to,
            int limit,
            long offset) {
        return jdbc.queryForList(
                "SELECT id,user_id,resource_id,action,occurred_at,values_json FROM"
                        + " gb2_operation_log WHERE tenant_id=:tenant AND dept_id=:dept AND"
                        + " category=:category AND occurred_at>=:from AND occurred_at<:to ORDER BY"
                        + " occurred_at DESC,id LIMIT :limit OFFSET :offset",
                args(tenant, dept, category, from, to)
                        .addValue("limit", limit)
                        .addValue("offset", offset));
    }

    /** 总数复用列表范围。 */
    public long count(String tenant, Long dept, String category, Instant from, Instant to) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM gb2_operation_log WHERE tenant_id=:tenant AND dept_id=:dept"
                        + " AND category=:category AND occurred_at>=:from AND occurred_at<:to",
                args(tenant, dept, category, from, to),
                Long.class);
    }

    /** 版本作为自然键前缀，参数化检查本组织规则引用。 */
    public long references(String tenant, Long dept, String protocol) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM gb2_protocol_registry WHERE tenant_id=:tenant AND"
                        + " dept_id=:dept AND kind<>'version' AND natural_key LIKE :prefix",
                new MapSqlParameterSource("tenant", tenant)
                        .addValue("dept", dept)
                        .addValue("prefix", protocol + ":%"),
                Long.class);
    }

    /** 公共时间范围参数统一使用UTC。 */
    private MapSqlParameterSource args(
            String tenant, Long dept, String category, Instant from, Instant to) {
        return new MapSqlParameterSource("tenant", tenant)
                .addValue("dept", dept)
                .addValue("category", category)
                .addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to));
    }
}
