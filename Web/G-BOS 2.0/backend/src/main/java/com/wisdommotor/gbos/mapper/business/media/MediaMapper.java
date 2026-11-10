package com.wisdommotor.gbos.mapper.business.media;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

import javax.sql.DataSource;

/** 媒体元数据与二进制分表存储；普通列表不会把文件体全部载入内存。 */
@Repository
public class MediaMapper {
    private final NamedParameterJdbcTemplate jdbc;

    /** 文件体操作复用应用连接池，不创建后台无限上传线程。 */
    public MediaMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    /** 文件与元数据同事务提交，失败时不会留下孤立磁盘文件。 */
    public void insert(
            String id,
            String tenant,
            Long dept,
            Long user,
            String vehicle,
            String kind,
            String name,
            String type,
            Instant at,
            byte[] bytes,
            String checksum,
            String metadata) {
        var args =
                scope(tenant, dept)
                        .addValue("id", id)
                        .addValue("user", user)
                        .addValue("vehicle", vehicle)
                        .addValue("kind", kind)
                        .addValue("name", name)
                        .addValue("type", type)
                        .addValue("at", Timestamp.from(at))
                        .addValue("size", bytes.length)
                        .addValue("checksum", checksum)
                        .addValue("metadata", metadata)
                        .addValue("content", bytes);
        jdbc.update(
                "INSERT INTO"
                    + " gb2_media(id,tenant_id,dept_id,user_id,vehicle_id,kind,file_name,content_type,recorded_at,byte_size,checksum,metadata_json)"
                    + " VALUES(:id,:tenant,:dept,:user,:vehicle,:kind,:name,:type,:at,:size,:checksum,:metadata)",
                args);
        jdbc.update("INSERT INTO gb2_media_content(media_id,content) VALUES(:id,:content)", args);
    }

    /** 读取授权媒体元信息，不能凭文件ID跨组织访问。 */
    public Map<String, Object> find(String tenant, Long dept, String id) {
        var rows =
                jdbc.queryForList(
                        "SELECT * FROM gb2_media WHERE tenant_id=:tenant AND dept_id=:dept AND"
                                + " id=:id",
                        scope(tenant, dept).addValue("id", id));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 内容读取再次在SQL内限定范围，不能绕过元数据授权。 */
    public byte[] content(String tenant, Long dept, String id) {
        var rows =
                jdbc.queryForList(
                        "SELECT c.content FROM gb2_media_content c JOIN gb2_media m ON"
                            + " m.id=c.media_id WHERE m.tenant_id=:tenant AND m.dept_id=:dept AND"
                            + " m.id=:id",
                        scope(tenant, dept).addValue("id", id),
                        byte[].class);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 在数据库完成车辆/时间/类型筛选与分页。 */
    public List<Map<String, Object>> query(
            String tenant,
            Long dept,
            String kind,
            String vehicle,
            Instant from,
            Instant to,
            int limit,
            long offset) {
        return jdbc.queryForList(
                "SELECT * FROM gb2_media"
                        + where()
                        + " ORDER BY recorded_at DESC,id LIMIT :limit OFFSET :offset",
                args(tenant, dept, kind, vehicle, from, to)
                        .addValue("limit", limit)
                        .addValue("offset", offset));
    }

    /** 总数使用与列表一致的条件。 */
    public long count(
            String tenant, Long dept, String kind, String vehicle, Instant from, Instant to) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM gb2_media" + where(),
                args(tenant, dept, kind, vehicle, from, to),
                Long.class);
    }

    /** 公共筛选子句只包含固定SQL标识符。 */
    private String where() {
        return " WHERE tenant_id=:tenant AND dept_id=:dept AND kind=:kind AND (:vehicle='' OR"
                + " vehicle_id=:vehicle) AND recorded_at>=:from AND recorded_at<:to";
    }

    /** 构造可信组织范围。 */
    private MapSqlParameterSource scope(String tenant, Long dept) {
        return new MapSqlParameterSource("tenant", tenant).addValue("dept", dept);
    }

    /** 绑定时间和车辆值，避免拼接用户输入。 */
    private MapSqlParameterSource args(
            String tenant, Long dept, String kind, String vehicle, Instant from, Instant to) {
        return scope(tenant, dept)
                .addValue("kind", kind)
                .addValue("vehicle", vehicle)
                .addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to));
    }
}
