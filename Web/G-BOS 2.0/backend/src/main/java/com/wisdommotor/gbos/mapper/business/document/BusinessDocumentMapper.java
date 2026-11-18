package com.wisdommotor.gbos.mapper.business.document;

import com.wisdommotor.gbos.domain.business.document.BusinessDocument;
import com.wisdommotor.gbos.domain.business.document.DocumentTable;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.*;

import javax.sql.DataSource;

/** 业务快照SQL层：统一范围与CAS语句，各领域的计算和关系规则仍由独立Service负责。 */
@Repository
public class BusinessDocumentMapper {
    private final NamedParameterJdbcTemplate jdbc;

    /** 使用应用事务管理的数据源，不创建额外连接池。 */
    public BusinessDocumentMapper(DataSource dataSource) {
        jdbc = new NamedParameterJdbcTemplate(dataSource);
    }

    /** 单条读取始终限定租户、组织与业务类型，写操作可申请行锁。 */
    public BusinessDocument find(
            DocumentTable table, String tenant, Long dept, String kind, String id, boolean lock) {
        var args = scope(tenant, dept, kind).addValue("id", id);
        var rows =
                jdbc.query(
                        "SELECT * FROM "
                                + table.sqlName()
                                + " WHERE tenant_id=:tenant AND dept_id=:dept AND kind=:kind AND"
                                + " id=:id"
                                + (lock ? " FOR UPDATE" : ""),
                        args,
                        this::row);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 使用唯一自然键读取当前组织配置，避免加载整张规则表。 */
    public BusinessDocument byNaturalKey(
            DocumentTable table, String tenant, Long dept, String kind, String key) {
        var rows =
                jdbc.query(
                        "SELECT * FROM "
                                + table.sqlName()
                                + " WHERE tenant_id=:tenant AND dept_id=:dept AND kind=:kind AND"
                                + " natural_key=:key",
                        scope(tenant, dept, kind).addValue("key", key),
                        this::row);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 使用同一谓词进行分页查询，排序包含唯一ID以稳定翻页。 */
    public List<BusinessDocument> search(
            DocumentTable table,
            String tenant,
            Long dept,
            String kind,
            BusinessQueryBo query,
            Map<String, String> filters) {
        var args =
                scope(tenant, dept, kind)
                        .addValue("limit", query.pageSize())
                        .addValue("offset", query.offset());
        String where = predicate(args, filters);
        return jdbc.query(
                "SELECT * FROM "
                        + table.sqlName()
                        + where
                        + " ORDER BY occurred_at DESC,id LIMIT :limit OFFSET :offset",
                args,
                this::row);
    }

    /** 总数与列表共享SQL条件，不在内存中过滤后伪装分页。 */
    public long count(
            DocumentTable table,
            String tenant,
            Long dept,
            String kind,
            Map<String, String> filters) {
        var args = scope(tenant, dept, kind);
        String where = predicate(args, filters);
        return jdbc.queryForObject(
                "SELECT count(*) FROM " + table.sqlName() + where, args, Long.class);
    }

    /** 从完整授权结果计算联动选项，不从当前分页的十条数据猜测。 */
    public List<String> distinctValues(DocumentTable table,String tenant,Long dept,String kind,String field,Map<String,String> filters) {
        var args=scope(tenant,dept,kind).addValue("fieldPath","$.\""+field+"\"");
        String where=predicate(args,filters);
        return jdbc.queryForList("SELECT DISTINCT JSON_UNQUOTE(JSON_EXTRACT(values_json,:fieldPath)) AS choice FROM "+table.sqlName()+where+" ORDER BY choice",args,String.class)
            .stream().filter(Objects::nonNull).filter(value->!value.isBlank()).toList();
    }

    /** 插入规范化业务键；数据库唯一键负责并发去重。 */
    public void insert(DocumentTable table, BusinessDocument document) {
        jdbc.update(
                "INSERT INTO "
                        + table.sqlName()
                        + "(id,tenant_id,dept_id,kind,vehicle_id,natural_key,occurred_at,version,values_json)"
                        + " VALUES(:id,:tenant,:dept,:kind,:vehicle,:natural,:at,0,:values)",
                parameters(document));
    }

    /** 乐观版本更新，返回受影响行数供Service判定冲突。 */
    public int update(DocumentTable table, BusinessDocument document) {
        return jdbc.update(
                "UPDATE "
                        + table.sqlName()
                        + " SET vehicle_id=:vehicle,natural_key=:natural,occurred_at=:at,values_json=:values,version=version+1"
                        + " WHERE id=:id AND tenant_id=:tenant AND dept_id=:dept AND kind=:kind AND"
                        + " version=:version",
                parameters(document));
    }

    /** 删除同样使用版本谓词，不允许并发编辑被静默覆盖。 */
    public int delete(DocumentTable table, BusinessDocument document) {
        return jdbc.update(
                "DELETE FROM "
                        + table.sqlName()
                        + " WHERE id=:id AND tenant_id=:tenant AND dept_id=:dept AND kind=:kind AND"
                        + " version=:version",
                parameters(document));
    }

    /** 给定车辆是否存在本领域历史，供档案引用保护使用。 */
    public long references(DocumentTable table, String tenant, String vehicle) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM "
                        + table.sqlName()
                        + " WHERE tenant_id=:tenant AND vehicle_id=:vehicle",
                new MapSqlParameterSource("tenant", tenant).addValue("vehicle", vehicle),
                Long.class);
    }

    /** 一次读取车辆的最新机务记录；同车的不同险种分别保留，避免逐车查询和漏保单。 */
    public List<BusinessDocument> latestMaintenance(
            String tenant, Long dept, List<String> vehicles) {
        if (vehicles.isEmpty()) return List.of();
        var args = scope(tenant, dept, "").addValue("vehicles", vehicles);
        return jdbc.query(
                "SELECT * FROM (SELECT m.*,ROW_NUMBER() OVER(PARTITION BY vehicle_id,kind,CASE WHEN"
                    + " kind='insurance' THEN JSON_UNQUOTE(JSON_EXTRACT(values_json,'$.\"保险类型\"'))"
                    + " ELSE '' END ORDER BY occurred_at DESC,id DESC) AS rank_no FROM"
                    + " gb2_maintenance m WHERE tenant_id=:tenant AND dept_id=:dept AND vehicle_id"
                    + " IN(:vehicles)) recent WHERE rank_no=1",
                args,
                this::row);
    }

    /** 一页设置批量回读，避免车辆列表出现每行一次的额外SQL。 */
    public List<BusinessDocument> byIds(
            DocumentTable table, String tenant, Long dept, String kind, List<String> ids) {
        if (ids.isEmpty()) return List.of();
        return jdbc.query(
                "SELECT * FROM "
                        + table.sqlName()
                        + " WHERE tenant_id=:tenant AND dept_id=:dept AND kind=:kind AND id"
                        + " IN(:ids)",
                scope(tenant, dept, kind).addValue("ids", ids),
                this::row);
    }

    /** 只接受预先构造的字面筛选，JSON模式转义SQL通配符；索引首先收窄组织与业务类型。 */
    private String predicate(MapSqlParameterSource args, Map<String, String> filters) {
        StringBuilder sql =
                new StringBuilder(" WHERE tenant_id=:tenant AND dept_id=:dept AND kind=:kind");
        int index = 0;
        for (var filter : filters.entrySet()) {
            if (filter.getValue().isBlank()) continue;
            String parameter = "q" + index++;
            if (filter.getKey().equals("from") || filter.getKey().equals("to")) {
                sql.append(" AND occurred_at")
                        .append(filter.getKey().equals("from") ? ">=:" : "<:")
                        .append(parameter);
                args.addValue(
                        parameter, Timestamp.from(java.time.Instant.parse(filter.getValue())));
            } else if (filter.getKey().equals("protocolId")) {
                sql.append(" AND natural_key LIKE :").append(parameter).append(" ESCAPE '!'");
                args.addValue(parameter,filter.getValue().replace("!","!!").replace("%","!%").replace("_","!_")+":%");
            } else if (filter.getKey().equals("vehicleId")) {
                sql.append(" AND vehicle_id=:").append(parameter);
                args.addValue(parameter, filter.getValue());
            } else {
                boolean exact=filter.getKey().startsWith("exact:");
                String field=exact?filter.getKey().substring(6):filter.getKey();
                String path = "path" + index;
                sql.append(" AND JSON_UNQUOTE(JSON_EXTRACT(values_json,:")
                        .append(path)
                        .append(exact?")) = :":")) LIKE :")
                        .append(parameter)
                        .append(exact?"":" ESCAPE '!'");
                args.addValue(
                        path,
                        "$.\""
                                + field.replace("\\", "\\\\").replace("\"", "\\\"")
                                + "\"");
                args.addValue(
                        parameter,
                        exact?filter.getValue():"%"
                                + filter.getValue()
                                        .replace("!", "!!")
                                        .replace("%", "!%")
                                        .replace("_", "!_")
                                + "%");
            }
        }
        return sql.toString();
    }

    /** 公共范围参数始终由可信会话提供。 */
    private MapSqlParameterSource scope(String tenant, Long dept, String kind) {
        return new MapSqlParameterSource("tenant", tenant)
                .addValue("dept", dept)
                .addValue("kind", kind);
    }

    /** 绑定业务快照字段，避免字符串拼接数据值。 */
    private MapSqlParameterSource parameters(BusinessDocument value) {
        return scope(value.tenantId(), value.deptId(), value.kind())
                .addValue("id", value.id())
                .addValue("vehicle", value.vehicleId())
                .addValue("natural", value.naturalKey())
                .addValue("at", Timestamp.from(value.occurredAt()))
                .addValue("version", value.version())
                .addValue("values", value.valuesJson());
    }

    /** 数据库行还原为领域快照，不向外暴露JDBC对象。 */
    private BusinessDocument row(ResultSet result, int index) throws SQLException {
        return new BusinessDocument(
                result.getString("id"),
                result.getString("tenant_id"),
                result.getLong("dept_id"),
                result.getString("kind"),
                result.getString("vehicle_id"),
                result.getString("natural_key"),
                result.getTimestamp("occurred_at").toInstant(),
                result.getLong("version"),
                result.getString("values_json"));
    }
}
