package com.wisdommotor.gbos.mapper.business.asset;

import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

import javax.sql.DataSource;

/** 资产列表专用读模型：直接投影可见列，列表不读取车辆照片等大字段。 */
@Repository
public class AssetReadMapper {
    private final NamedParameterJdbcTemplate jdbc;

    /** 复用现有连接池与事务。 */
    public AssetReadMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    /** 车辆核心、扩展资料、组织和当前终端一次查询，兼容尚无扩展资料的老档案。 */
    public List<Map<String, Object>> vehicles(String tenant, Long dept, BusinessQueryBo query) {
        var args = scope(tenant, dept, query);
        String from = vehicleFrom();
        String where = vehiclePredicate(query, args, dept != null);
        String projection = vehicleProjection();
        return jdbc.queryForList(
                projection + from + where + " ORDER BY v.id LIMIT :limit OFFSET :offset", args);
    }

    /** 车辆总数复用与列表一致的组织和字段条件。 */
    public long vehicleCount(String tenant, Long dept, BusinessQueryBo query) {
        var args = scope(tenant, dept, query);
        return jdbc.queryForObject(
                "SELECT count(*)"
                        + vehicleFrom()
                        + vehiclePredicate(query, args, dept != null),
                args,
                Long.class);
    }

    /** 终端分页安装状态由绑定事实计算，字段筛选直接在SQL完成。 */
    public List<Map<String, Object>> terminals(String tenant, Long dept, BusinessQueryBo query) {
        var args = scope(tenant, dept, query);
        var fields = terminalFields();
        StringBuilder sql =
                new StringBuilder(
                        "SELECT v.id AS _id,v.version AS _version,v.terminal_no AS"
                                + " `终端号`,v.protocol_type AS `协议类型`,d.dept_name AS `组织名称`,"
                                + installed()
                                + " AS `安装情况`");
        for (String label : List.of("终端类型", "终端型号", "手机号码", "终端厂家", "出厂日期", "GPS数据时区"))
            sql.append(',').append(json("p", label)).append(" AS `").append(label).append('`');
        sql.append(terminalFrom())
                .append(predicate(query.filters(), fields, args))
                .append(" ORDER BY v.id LIMIT :limit OFFSET :offset");
        return jdbc.queryForList(sql.toString(), args);
    }

    /** 终端总数与分页一致，避免安装筛选只影响当前页。 */
    public long terminalCount(String tenant, Long dept, BusinessQueryBo query) {
        var args = scope(tenant, dept, query);
        return jdbc.queryForObject(
                "SELECT count(*)"
                        + terminalFrom()
                        + predicate(query.filters(), terminalFields(), args),
                args,
                Long.class);
    }

    /** 报表批量读取轻量资产资料，不读取照片且不逐车辆查询。 */
    public List<Map<String, Object>> metadata(String tenant, Long dept, List<String> ids) {
        if (ids.isEmpty()) return List.of();
        var args = scope(tenant, dept, new BusinessQueryBo(1, 1, Map.of())).addValue("ids", ids);
        return jdbc.queryForList(
                vehicleProjection()
                        + vehicleFrom()
                        + " WHERE v.tenant_id=:tenant AND v.dept_id=:dept AND v.id IN(:ids)",
                args);
    }

    /** 车辆列表和报表共享可见字段投影，模型扩充不会让两处字段漂移。 */
    private String vehicleProjection() {
        return "SELECT v.id AS _id,v.version AS _version,v.id AS vehicleId,v.plate_no AS"
                + " `车牌号`,v.plate_no AS `车辆`,v.vin AS `VIN码`,v.energy_type AS `能源类型`,COALESCE(o.name,'未分配组织')"
                + " AS `组织名称`,"
                + terminalNumbers()
                + " AS `终端号`,"
                + json("p", "车型")
                + " AS `车型`,"
                + json("p", "自编号")
                + " AS `自编号`,"
                + json("p", "车牌颜色")
                + " AS `车牌颜色`,"
                + json("p", "生产序号")
                + " AS `生产序号`,"
                + json("p", "历史分组")
                + " AS importedGroup,"
                + json("p", "原平台终端号")
                + " AS importedTerminal,"
                + json("p", "生产厂家")
                + " AS `生产厂家`,"
                + json("p", "出厂日期")
                + " AS `出厂日期`,"
                + json("p", "车辆状态")
                + " AS `车辆状态`,"
                + json("p", "车厂")
                + " AS `车厂`,"
                + json("s", "里程方案")
                + " AS `里程方案`";
    }

    /** 固定表连接及可信范围谓词不会由页面输入替换。 */
    private String vehicleFrom() {
        return " FROM gb2_vehicle v LEFT JOIN gb2_vehicle_profile p ON p.id=v.id AND"
                + " p.tenant_id=v.tenant_id AND p.dept_id=v.dept_id AND p.kind='vehicle' LEFT"
                + " JOIN gb2_vehicle_setting s ON s.id=v.id AND s.tenant_id=v.tenant_id AND"
                + " s.dept_id=v.dept_id AND s.kind='vehicle'"
                + " LEFT JOIN gb2_vehicle_organization o ON o.tenant_id=v.tenant_id AND o.dept_id=COALESCE(v.vehicle_org_id,v.dept_id)";
    }

    /** 终端与其扩展一对一连接，不把历史绑定乘成多行。 */
    private String terminalFrom() {
        return " FROM gb2_terminal v LEFT JOIN gb2_terminal_profile p ON p.id=v.id AND"
                + " p.tenant_id=v.tenant_id AND p.dept_id=v.dept_id AND p.kind='terminal' LEFT"
                + " JOIN sys_dept d ON d.tenant_id=v.tenant_id AND d.dept_id=v.dept_id AND"
                + " d.del_flag='0'";
    }

    /** 所有生效终端显示为有序列表，避免擅自定义主终端。 */
    private String terminalNumbers() {
        return "(SELECT GROUP_CONCAT(t.terminal_no ORDER BY t.terminal_no SEPARATOR ',') FROM"
                + " gb2_binding b JOIN gb2_terminal t ON t.id=b.terminal_id AND"
                + " t.tenant_id=b.tenant_id AND t.dept_id=b.dept_id WHERE"
                + " b.tenant_id=v.tenant_id AND b.dept_id=v.dept_id AND b.vehicle_id=v.id AND"
                + " b.starts_at<=:now AND (b.ends_at IS NULL OR b.ends_at>:now))";
    }

    /** 当前时刻有生效绑定才属于已安装。 */
    private String installed() {
        return "CASE WHEN EXISTS(SELECT 1 FROM gb2_binding b WHERE b.tenant_id=v.tenant_id AND"
                + " b.dept_id=v.dept_id AND b.terminal_id=v.id AND b.starts_at<=:now AND"
                + " (b.ends_at IS NULL OR b.ends_at>:now)) THEN '已安装' ELSE '未安装' END";
    }

    /** 仅服务端声明的字段表达式进入SQL。 */
    private Map<String, String> vehicleFields() {
        var fields = new LinkedHashMap<String, String>();
        fields.put("vehicleId", "v.id");
        fields.put("车辆", "v.plate_no");
        fields.put("车牌号", "v.plate_no");
        fields.put("VIN码", "v.vin");
        fields.put("能源类型", "v.energy_type");
        fields.put("组织名称", "COALESCE(o.name,'未分配组织')");
        fields.put("终端号", terminalNumbers());
        for (String field : List.of("车型", "车辆状态", "生产序号", "车牌颜色", "自编号"))
            fields.put(field, json("p", field));
        return fields;
    }

    /** 安装状态和协议为计算/核心字段，其余白名单来自扩展资料。 */
    private Map<String, String> terminalFields() {
        var fields = new LinkedHashMap<String, String>();
        fields.put("终端号", "v.terminal_no");
        fields.put("协议类型", "v.protocol_type");
        fields.put("组织名称", "d.dept_name");
        fields.put("安装情况", installed());
        for (String field : List.of("终端类型", "终端型号", "手机号码", "终端厂家", "GPS数据时区"))
            fields.put(field, json("p", field));
        return fields;
    }

    /** JSON路径来自固定源码字段，字段值始终使用参数绑定。 */
    private String json(String alias, String field) {
        return "JSON_UNQUOTE(JSON_EXTRACT(" + alias + ".values_json,'$.\"" + field + "\"'))";
    }

    private String vehiclePredicate(BusinessQueryBo query, MapSqlParameterSource args, boolean scopedToPartition) {
        var filters = new LinkedHashMap<>(query.filters());
        String selection = filters.remove("vehicleIds");
        String organizations = filters.remove("organizationIds");
        String scoped = predicate(filters, vehicleFields(), args, scopedToPartition);
        if (organizations != null && !organizations.isBlank()) {
            var ids = java.util.Arrays.stream(organizations.split(",", -1)).distinct().toList();
            if (ids.size() > 1000 || ids.stream().anyMatch(id -> !id.matches("[1-9]\\d{0,18}"))) {
                throw new BusinessFault("QUERY_INVALID", "车辆组织筛选无效。");
            }
            args.addValue("selectedOrganizations", ids.stream().map(Long::parseLong).toList());
            scoped += " AND COALESCE(v.vehicle_org_id,v.dept_id) IN (:selectedOrganizations)";
        }
        if (selection == null || selection.isBlank()) return scoped;
        var ids = java.util.Arrays.stream(selection.split(",")).map(String::strip)
                .filter(id -> !id.isEmpty()).distinct().toList();
        if (ids.isEmpty() || ids.size() > 1000 || ids.stream().anyMatch(id -> id.length() > 36)) {
            throw new BusinessFault("QUERY_INVALID", "车辆分组筛选最多支持 1000 辆有效车辆。");
        }
        args.addValue("selectedVehicles", ids);
        return scoped + " AND v.id IN (:selectedVehicles)";
    }

    /** 标准条件先限定组织，再进行字面子串匹配；未知条件明确拒绝。 */
    private String predicate(
            Map<String, String> input, Map<String, String> fields, MapSqlParameterSource args) {
        return predicate(input, fields, args, true);
    }

    private String predicate(Map<String, String> input, Map<String, String> fields, MapSqlParameterSource args,
            boolean scopedToPartition) {
        StringBuilder sql = new StringBuilder(" WHERE v.tenant_id=:tenant");
        if (scopedToPartition) sql.append(" AND v.dept_id=:dept");
        int index = 0;
        for (var filter : input.entrySet()) {
            if (filter.getValue().isBlank()) continue;
            String expression = fields.get(filter.getKey());
            if (expression == null)
                throw new BusinessFault("QUERY_INVALID", "不支持的资产筛选：" + filter.getKey());
            String key = "q" + index++;
            sql.append(" AND ")
                    .append(expression)
                    .append(filter.getKey().equals("vehicleId") ? "=:" : " LIKE :")
                    .append(key);
            if (!filter.getKey().equals("vehicleId")) sql.append(" ESCAPE '!'");
            String value =
                    filter.getValue().replace("!", "!!").replace("%", "!%").replace("_", "!_");
            args.addValue(
                    key,
                    filter.getKey().equals("vehicleId") ? filter.getValue() : "%" + value + "%");
        }
        return sql.toString();
    }

    /** 同一页的当前时刻固定一次，分页绑定状态保持一致。 */
    private MapSqlParameterSource scope(String tenant, Long dept, BusinessQueryBo query) {
        return new MapSqlParameterSource("tenant", tenant)
                .addValue("dept", dept)
                .addValue("limit", query.pageSize())
                .addValue("offset", query.offset())
                .addValue("now", Timestamp.from(Instant.now()));
    }
}
