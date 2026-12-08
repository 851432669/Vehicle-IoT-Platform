package com.wisdommotor.gbos.mapper.business.fleet;

import com.wisdommotor.gbos.domain.business.fleet.Terminal;
import com.wisdommotor.gbos.domain.business.fleet.Vehicle;

import org.apache.ibatis.annotations.*;
import java.time.Instant;
import java.util.List;
import java.util.Set;

/** 档案与绑定持久化，范围谓词不由调用端传入。 */
@Mapper
public interface FleetMapper {
    /** 监控目录批量读取生效终端，避免每辆车额外执行一次绑定查询。 */
    @Select(
            "SELECT b.vehicle_id,t.terminal_no FROM gb2_binding b JOIN gb2_terminal t ON"
                + " t.id=b.terminal_id AND t.tenant_id=b.tenant_id AND t.dept_id=b.dept_id WHERE"
                + " b.tenant_id=#{tenant} AND b.dept_id=#{dept} AND b.starts_at<=#{now} AND"
                + " (b.ends_at IS NULL OR b.ends_at>#{now}) ORDER BY b.vehicle_id,b.terminal_id")
    List<java.util.Map<String, Object>> activeBindingsForScope(
            @Param("tenant") String tenant, @Param("dept") Long dept, @Param("now") Instant now);

    /** 精确查询当前组织的车牌、VIN、车辆 ID 或生效终端号；最多两行即可判断歧义。 */
    @Select("""
            SELECT v.id,v.tenant_id,v.dept_id,v.vin,v.plate_no,v.energy_type,v.version
              FROM gb2_vehicle v
             WHERE v.tenant_id=#{tenant} AND v.dept_id=#{dept}
               AND (LOWER(v.id)=#{identifier} OR LOWER(v.vin)=#{identifier} OR LOWER(v.plate_no)=#{identifier}
                    OR EXISTS (SELECT 1 FROM gb2_binding b JOIN gb2_terminal t
                                ON t.id=b.terminal_id AND t.tenant_id=b.tenant_id AND t.dept_id=b.dept_id
                               WHERE b.tenant_id=v.tenant_id AND b.dept_id=v.dept_id AND b.vehicle_id=v.id
                                 AND b.starts_at<=#{now} AND (b.ends_at IS NULL OR b.ends_at>#{now})
                                 AND LOWER(t.terminal_no)=#{identifier}))
             ORDER BY v.id LIMIT 2
            """)
    List<Vehicle> resolveIdentifier(@Param("tenant") String tenant, @Param("dept") Long dept,
                                    @Param("identifier") String identifier, @Param("now") Instant now);

    /** 组织显示名只能读取当前租户已授权组织。 */
    @Select(
            "SELECT dept_name FROM sys_dept WHERE tenant_id=#{tenant} AND dept_id=#{dept} AND"
                    + " del_flag='0'")
    String departmentName(@Param("tenant") String tenant, @Param("dept") Long dept);

    @Update("""
            UPDATE sys_dept SET dept_name=#{name}
             WHERE tenant_id=#{tenant} AND dept_id=#{dept} AND dept_name=#{current} AND del_flag='0'
            """)
    int renameDepartment(@Param("tenant") String tenant, @Param("dept") Long dept,
                         @Param("current") String current, @Param("name") String name);

    /** 查找本组织指定编号的终端，供车辆编辑子表绑定。 */
    @Select(
            "SELECT id,tenant_id,dept_id,terminal_no,protocol_type,version FROM gb2_terminal WHERE"
                    + " tenant_id=#{tenant} AND dept_id=#{dept} AND terminal_no=#{number}")
    Terminal terminalByNumber(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("number") String number);

    /** 读取当前生效的多终端绑定，不任意选择一个作为主终端。 */
    @Select(
            "SELECT b.id,b.terminal_id,t.terminal_no,t.protocol_type FROM gb2_binding b JOIN"
                    + " gb2_terminal t ON t.id=b.terminal_id AND t.tenant_id=b.tenant_id AND"
                    + " t.dept_id=b.dept_id WHERE b.tenant_id=#{tenant} AND b.dept_id=#{dept} AND"
                    + " b.vehicle_id=#{vehicle} AND b.starts_at<=#{now} AND (b.ends_at IS NULL OR"
                    + " b.ends_at>#{now}) ORDER BY b.terminal_id")
    List<java.util.Map<String, Object>> activeBindings(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("vehicle") String vehicle,
            @Param("now") Instant now);

    /** 安装状态由当前绑定事实计算，不能通过终端表单伪造。 */
    @Select(
            "SELECT count(*) FROM gb2_binding WHERE tenant_id=#{tenant} AND dept_id=#{dept} AND"
                    + " terminal_id=#{terminal} AND starts_at<=#{now} AND (ends_at IS NULL OR"
                    + " ends_at>#{now})")
    long activeTerminalBindings(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("terminal") String terminal,
            @Param("now") Instant now);

    /** 解绑关闭半开时间区间，保留历史，不删除旧绑定。 */
    @Update(
            "UPDATE gb2_binding SET ends_at=#{now} WHERE id=#{id} AND tenant_id=#{tenant} AND"
                    + " dept_id=#{dept} AND ends_at IS NULL")
    int endBinding(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("id") String id,
            @Param("now") Instant now);

    /** 读取单车档案并校验范围。 */
    @Select(
            "SELECT id,tenant_id,dept_id,vin,plate_no,energy_type,version FROM gb2_vehicle WHERE"
                    + " tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id}")
    Vehicle vehicle(
            @Param("tenant") String tenant, @Param("dept") Long dept, @Param("id") String id);

    /** 创建车辆，由唯一键阻止同租户重复VIN。 */
    @Insert(
            "INSERT INTO gb2_vehicle(id,tenant_id,dept_id,vin,plate_no,energy_type,version)"
                    + " VALUES(#{id},#{tenantId},#{deptId},#{vin},#{plateNo},#{energyType},0)")
    void insertVehicle(Vehicle vehicle);

    /** 创建独立设备档案。 */
    @Insert(
            "INSERT INTO gb2_terminal(id,tenant_id,dept_id,terminal_no,protocol_type,version)"
                    + " VALUES(#{id},#{tenantId},#{deptId},#{terminalNo},#{protocolType},0)")
    void insertTerminal(Terminal terminal);

    /** 串行化同一终端的写入，避免并发双重绑定或删除与绑定竞争。 */
    @Select(
            "SELECT id,tenant_id,dept_id,terminal_no,protocol_type,version FROM gb2_terminal WHERE"
                    + " tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id} FOR UPDATE")
    Terminal lockTerminal(
            @Param("tenant") String tenant, @Param("dept") Long dept, @Param("id") String id);

    /** 检查新开放区间与历史区间的交集，不仅检查当前绑定。 */
    @Select(
            "SELECT count(*) FROM gb2_binding WHERE tenant_id=#{tenant} AND terminal_id=#{terminal}"
                    + " AND (ends_at IS NULL OR ends_at>#{start})")
    long overlapping(
            @Param("tenant") String tenant,
            @Param("terminal") String terminal,
            @Param("start") Instant start);

    /** 新建半开绑定区间，由事务锁保护。 */
    @Insert(
            "INSERT INTO gb2_binding(id,tenant_id,dept_id,vehicle_id,terminal_id,starts_at)"
                    + " VALUES(#{id},#{tenant},#{dept},#{vehicle},#{terminal},#{start})")
    void bind(
            @Param("id") String id,
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("vehicle") String vehicle,
            @Param("terminal") String terminal,
            @Param("start") Instant start);

    /** 列表和导出复用同一筛选谓词，通配符以感叹号转义。 */
    @Select({
        "<script>SELECT id,tenant_id,dept_id,vin,plate_no,energy_type,version FROM gb2_vehicle"
                + " WHERE tenant_id=#{tenant} AND dept_id=#{dept}",
        "<if test='q != null and q != &quot;&quot;'> AND (vin LIKE CONCAT('%',#{q},'%') ESCAPE '!'"
                + " OR plate_no LIKE CONCAT('%',#{q},'%') ESCAPE '!')</if>",
        "<if test='energy != null and energy != &quot;&quot;'> AND energy_type=#{energy}</if>",
        "ORDER BY id LIMIT #{limit} OFFSET #{offset}</script>"
    })
    List<Vehicle> search(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("q") String q,
            @Param("energy") String energy,
            @Param("limit") int limit,
            @Param("offset") long offset);

    /** 总数与分页数据保持相同筛选条件。 */
    @Select({
        "<script>SELECT count(*) FROM gb2_vehicle WHERE tenant_id=#{tenant} AND dept_id=#{dept}",
        "<if test='q != null and q != &quot;&quot;'> AND (vin LIKE CONCAT('%',#{q},'%') ESCAPE '!'"
                + " OR plate_no LIKE CONCAT('%',#{q},'%') ESCAPE '!')</if>",
        "<if test='energy != null and energy != &quot;&quot;'> AND"
                + " energy_type=#{energy}</if></script>"
    })
    long searchCount(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("q") String q,
            @Param("energy") String energy);

    /** 编辑、删除及绑定使用同一车辆锁，避免删除与建立引用竞争。 */
    @Select(
            "SELECT id,tenant_id,dept_id,vin,plate_no,energy_type,version FROM gb2_vehicle WHERE"
                    + " tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id} FOR UPDATE")
    Vehicle lockVehicle(
            @Param("tenant") String tenant, @Param("dept") Long dept, @Param("id") String id);

    @Select({
        "<script>",
        "SELECT id FROM gb2_vehicle WHERE tenant_id=#{tenant} AND dept_id=#{dept} AND id IN",
        "<foreach item='id' collection='ids' open='(' separator=',' close=')'>#{id}</foreach>",
        "ORDER BY id FOR UPDATE",
        "</script>"
    })
    List<String> lockVehicleIds(@Param("tenant") String tenant, @Param("dept") Long dept,
                                @Param("ids") Set<String> ids);

    /** 使用版本谓词更新白名单字段。 */
    @Update(
            "UPDATE gb2_vehicle SET"
                + " vin=#{v.vin},plate_no=#{v.plateNo},energy_type=#{v.energyType},version=version+1"
                + " WHERE tenant_id=#{v.tenantId} AND dept_id=#{v.deptId} AND id=#{v.id} AND"
                + " version=#{v.version}")
    int updateVehicle(@Param("v") Vehicle vehicle);

    /** 所有历史绑定和报警引用都会阻止物理删除，不级联删除业务事实。 */
    @Select(
            "SELECT (SELECT count(*) FROM gb2_binding WHERE tenant_id=#{tenant} AND"
                + " vehicle_id=#{id}) + (SELECT count(*) FROM gb2_alarm WHERE tenant_id=#{tenant}"
                + " AND vehicle_id=#{id}) + (SELECT count(*) FROM gb2_telemetry WHERE"
                + " tenant_id=#{tenant} AND vehicle_id=#{id}) + (SELECT count(*) FROM"
                + " gb2_signal_fact WHERE tenant_id=#{tenant} AND vehicle_id=#{id}) + (SELECT"
                + " count(*) FROM gb2_command WHERE tenant_id=#{tenant} AND vehicle_id=#{id}) +"
                + " (SELECT count(*) FROM gb2_media WHERE tenant_id=#{tenant} AND vehicle_id=#{id})"
                + " + (SELECT count(*) FROM gb2_maintenance WHERE tenant_id=#{tenant} AND"
                + " vehicle_id=#{id}) + (SELECT count(*) FROM gb2_fence WHERE tenant_id=#{tenant}"
                + " AND values_json LIKE CONCAT('%',#{id},'%')) + (SELECT count(*) FROM"
                + " gb2_platform_rule WHERE tenant_id=#{tenant} AND values_json LIKE"
                + " CONCAT('%',#{id},'%'))")
    long vehicleReferences(@Param("tenant") String tenant, @Param("id") String id);

    /** 条件删除没有业务引用的档案，删除前保存审计快照。 */
    @Delete(
            "DELETE FROM gb2_vehicle WHERE tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id} AND"
                    + " version=#{version}")
    int deleteVehicle(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("id") String id,
            @Param("version") long version);

    /** 操作者、动作与字段快照同业务变更提交。 */
    @Insert(
            "INSERT INTO"
                + " gb2_vehicle_audit(id,tenant_id,dept_id,vehicle_id,action,user_id,vin,plate_no,energy_type,resource_version,occurred_at)"
                + " VALUES(#{id},#{v.tenantId},#{v.deptId},#{v.id},#{action},#{user},#{v.vin},#{v.plateNo},#{v.energyType},#{v.version},#{time})")
    void auditVehicle(
            @Param("id") String id,
            @Param("v") Vehicle vehicle,
            @Param("action") String action,
            @Param("user") Long user,
            @Param("time") Instant time);

    /** 终端列表与总数共用同一筛选谓词，关键词只作字面子串。 */
    @Select({
        "<script>SELECT id,tenant_id,dept_id,terminal_no,protocol_type,version FROM gb2_terminal"
                + " WHERE tenant_id=#{tenant} AND dept_id=#{dept}",
        "<if test='q != null and q != &quot;&quot;'> AND terminal_no LIKE CONCAT('%',#{q},'%')"
                + " ESCAPE '!'</if>",
        "<if test='protocol != null and protocol != &quot;&quot;'> AND"
                + " protocol_type=#{protocol}</if>",
        "ORDER BY id LIMIT #{limit} OFFSET #{offset}</script>"
    })
    List<Terminal> searchTerminals(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("q") String q,
            @Param("protocol") String protocol,
            @Param("limit") int limit,
            @Param("offset") long offset);

    /** 终端总数与分页数据保持相同筛选条件。 */
    @Select({
        "<script>SELECT count(*) FROM gb2_terminal WHERE tenant_id=#{tenant} AND dept_id=#{dept}",
        "<if test='q != null and q != &quot;&quot;'> AND terminal_no LIKE CONCAT('%',#{q},'%')"
                + " ESCAPE '!'</if>",
        "<if test='protocol != null and protocol != &quot;&quot;'> AND"
                + " protocol_type=#{protocol}</if></script>"
    })
    long searchTerminalCount(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("q") String q,
            @Param("protocol") String protocol);

    /** 读取单台终端档案并校验范围。 */
    @Select(
            "SELECT id,tenant_id,dept_id,terminal_no,protocol_type,version FROM gb2_terminal WHERE"
                    + " tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id}")
    Terminal terminal(
            @Param("tenant") String tenant, @Param("dept") Long dept, @Param("id") String id);

    /** 使用版本谓词更新终端白名单字段。 */
    @Update(
            "UPDATE gb2_terminal SET"
                + " terminal_no=#{t.terminalNo},protocol_type=#{t.protocolType},version=version+1"
                + " WHERE tenant_id=#{t.tenantId} AND dept_id=#{t.deptId} AND id=#{t.id} AND"
                + " version=#{t.version}")
    int updateTerminal(@Param("t") Terminal terminal);

    /** 历史绑定引用会阻止物理删除，不级联删除业务事实。 */
    @Select("SELECT count(*) FROM gb2_binding WHERE tenant_id=#{tenant} AND terminal_id=#{id}")
    long terminalReferences(@Param("tenant") String tenant, @Param("id") String id);

    /** 条件删除没有绑定引用的终端，删除前保存审计快照。 */
    @Delete(
            "DELETE FROM gb2_terminal WHERE tenant_id=#{tenant} AND dept_id=#{dept} AND id=#{id}"
                    + " AND version=#{version}")
    int deleteTerminal(
            @Param("tenant") String tenant,
            @Param("dept") Long dept,
            @Param("id") String id,
            @Param("version") long version);

    /** 终端操作者、动作与字段快照同业务变更提交。 */
    @Insert(
            "INSERT INTO"
                + " gb2_terminal_audit(id,tenant_id,dept_id,terminal_id,action,user_id,terminal_no,protocol_type,resource_version,occurred_at)"
                + " VALUES(#{id},#{t.tenantId},#{t.deptId},#{t.id},#{action},#{user},#{t.terminalNo},#{t.protocolType},#{t.version},#{time})")
    void auditTerminal(
            @Param("id") String id,
            @Param("t") Terminal terminal,
            @Param("action") String action,
            @Param("user") Long user,
            @Param("time") Instant time);
}
