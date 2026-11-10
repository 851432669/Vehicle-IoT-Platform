package com.wisdommotor.gbos.mapper.business.command;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

import javax.sql.DataSource;

/** 持久化命令队列，网关通过行锁跳过其他工作者已领取的命令。 */
@Repository
public class CommandMapper {
    /** 请求批次先占用唯一键再加行锁，原子固定整批车辆和载荷，不只对单辆车去重。 */
    public String reserveBatch(String tenant, Long dept, Long user, String request, String intent) {
        var args =
                scope(tenant, dept)
                        .addValue("user", user)
                        .addValue("request", request)
                        .addValue("intent", intent);
        jdbc.update(
                "INSERT INTO gb2_command_batch(tenant_id,dept_id,user_id,request_key,request_json)"
                        + " VALUES(:tenant,:dept,:user,:request,:intent) ON DUPLICATE KEY UPDATE"
                        + " request_key=request_key",
                args);
        return jdbc.queryForObject(
                "SELECT request_json FROM gb2_command_batch WHERE tenant_id=:tenant AND"
                        + " dept_id=:dept AND user_id=:user AND request_key=:request FOR UPDATE",
                args,
                String.class);
    }

    /** 成功提交的批次整体重放，返回原命令而不是根据现行协议再次生成新命令。 */
    public List<Map<String, Object>> batch(String tenant, Long dept, Long user, String request) {
        return jdbc.queryForList(
                "SELECT * FROM gb2_command WHERE tenant_id=:tenant AND dept_id=:dept AND"
                        + " user_id=:user AND request_key=:request ORDER BY vehicle_id",
                scope(tenant, dept).addValue("user", user).addValue("request", request));
    }

    private final NamedParameterJdbcTemplate jdbc;

    /** 使用应用连接池参与服务事务。 */
    public CommandMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    /** 创建时仅标记QUEUED/UNKNOWN，不将数据库写入成功等同设备执行成功。 */
    public void insert(
            String id,
            String tenant,
            Long dept,
            Long user,
            String vehicle,
            String request,
            String type,
            String payload) {
        jdbc.update(
                "INSERT INTO"
                    + " gb2_command(id,tenant_id,dept_id,user_id,vehicle_id,request_key,command_type,payload_json,send_state,execution_state,version,created_at)"
                    + " VALUES(:id,:tenant,:dept,:user,:vehicle,:request,:type,:payload,'QUEUED','UNKNOWN',0,:now)",
                scope(tenant, dept)
                        .addValue("id", id)
                        .addValue("user", user)
                        .addValue("vehicle", vehicle)
                        .addValue("request", request)
                        .addValue("type", type)
                        .addValue("payload", payload)
                        .addValue("now", Timestamp.from(Instant.now())));
    }

    /** 读取指定组织命令，写入状态变更时可加锁。 */
    public Map<String, Object> find(String tenant, Long dept, String id, boolean lock) {
        var rows =
                jdbc.queryForList(
                        "SELECT * FROM gb2_command WHERE tenant_id=:tenant AND dept_id=:dept AND"
                                + " id=:id"
                                + (lock ? " FOR UPDATE" : ""),
                        scope(tenant, dept).addValue("id", id));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 工作领取使用SKIP LOCKED，多个网关消费者不抢同一行。 */
    public List<Map<String, Object>> claimable(String tenant, Long dept, int count) {
        return jdbc.queryForList(
                "SELECT * FROM gb2_command WHERE tenant_id=:tenant AND dept_id=:dept AND"
                        + " send_state='QUEUED' ORDER BY created_at,id LIMIT :count FOR UPDATE SKIP"
                        + " LOCKED",
                scope(tenant, dept).addValue("count", count));
    }

    /** 领取后写入限时令牌，超时不自动重发控制指令。 */
    public void claim(String tenant, Long dept, String id, String token, Instant expires) {
        jdbc.update(
                "UPDATE gb2_command SET"
                    + " send_state='DISPATCHING',lease_token=:token,lease_until=:expires,version=version+1"
                    + " WHERE tenant_id=:tenant AND dept_id=:dept AND id=:id AND"
                    + " send_state='QUEUED'",
                scope(tenant, dept)
                        .addValue("id", id)
                        .addValue("token", token)
                        .addValue("expires", Timestamp.from(expires)));
    }

    /** CAS提交真实发送/执行结果，租约令牌由Service验证。 */
    public int transition(
            String tenant,
            Long dept,
            String id,
            long version,
            String send,
            String execution,
            String detail) {
        return jdbc.update(
                "UPDATE gb2_command SET"
                    + " send_state=:send,execution_state=:execution,result_detail=:detail,version=version+1"
                    + " WHERE tenant_id=:tenant AND dept_id=:dept AND id=:id AND version=:version",
                scope(tenant, dept)
                        .addValue("id", id)
                        .addValue("version", version)
                        .addValue("send", send)
                        .addValue("execution", execution)
                        .addValue("detail", detail));
    }

    /** 用户日志不包含网关租约令牌或其他组织字段。 */
    public List<Map<String, Object>> query(
            String tenant,
            Long dept,
            String type,
            Instant from,
            Instant to,
            int limit,
            long offset) {
        return jdbc.queryForList(
                "SELECT"
                    + " id,vehicle_id,command_type,payload_json,send_state,execution_state,result_detail,version,user_id,created_at"
                    + " FROM gb2_command WHERE tenant_id=:tenant AND dept_id=:dept AND (:type='' OR"
                    + " command_type=:type) AND created_at>=:from AND created_at<:to ORDER BY"
                    + " created_at DESC,id LIMIT :limit OFFSET :offset",
                range(tenant, dept, type, from, to)
                        .addValue("limit", limit)
                        .addValue("offset", offset));
    }

    /** 统计同一筛选范围命令数量。 */
    public long count(String tenant, Long dept, String type, Instant from, Instant to) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM gb2_command WHERE tenant_id=:tenant AND dept_id=:dept AND"
                    + " (:type='' OR command_type=:type) AND created_at>=:from AND created_at<:to",
                range(tenant, dept, type, from, to),
                Long.class);
    }

    /** 形成可信范围SQL参数。 */
    private MapSqlParameterSource scope(String tenant, Long dept) {
        return new MapSqlParameterSource("tenant", tenant).addValue("dept", dept);
    }

    /** 日志日期边界使用半开区间。 */
    private MapSqlParameterSource range(
            String tenant, Long dept, String type, Instant from, Instant to) {
        return scope(tenant, dept)
                .addValue("type", type)
                .addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to));
    }
}
