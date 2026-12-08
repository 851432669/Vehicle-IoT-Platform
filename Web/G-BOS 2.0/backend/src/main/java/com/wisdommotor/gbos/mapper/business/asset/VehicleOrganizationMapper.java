package com.wisdommotor.gbos.mapper.business.asset;

import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class VehicleOrganizationMapper {
    private final JdbcTemplate jdbc;

    public VehicleOrganizationMapper(DataSource source) {
        jdbc = new JdbcTemplate(source);
    }

    public record Organization(long id, String name, long parentId) {}
    public record Vehicle(String id, String name, long organizationId) {}

    public List<Organization> organizations(String tenant) {
        return jdbc.query("""
                SELECT o.dept_id,o.name,o.parent_id
                FROM gb2_vehicle_organization o LEFT JOIN sys_dept d
                  ON d.tenant_id=o.tenant_id AND d.dept_id=o.dept_id AND d.del_flag='0'
                WHERE o.tenant_id=? ORDER BY d.ancestors,d.order_num,o.name,o.dept_id
                """, (row, n) -> new Organization(row.getLong(1), row.getString(2), row.getLong(3)), tenant);
    }

    public void insertOrganization(
            RequestIdentity who, long id, String name, long parent, String ancestors) {
        jdbc.update("""
                INSERT INTO sys_dept (dept_id,tenant_id,parent_id,ancestors,dept_name,dept_category,status,del_flag,create_by,create_time)
                VALUES (?,?,?,?,?,?,'0','0',?,CURRENT_TIMESTAMP)
                """, id, who.tenantId(), parent, ancestors, name, "GBOS_VEHICLE", who.userId());
        jdbc.update("INSERT INTO gb2_vehicle_organization (tenant_id,dept_id,name,parent_id) VALUES (?,?,?,?)",
                who.tenantId(), id, name, parent);
    }

    /** 新增子组织时拼接 ancestors；父组织缺失则视为顶层。 */
    public String ancestorsOf(String tenant, long id) {
        return jdbc.query("SELECT ancestors FROM sys_dept WHERE tenant_id=? AND dept_id=? AND del_flag='0'",
                (row, n) -> row.getString(1), tenant, id).stream().findFirst().orElse(null);
    }

    public long parentOf(String tenant, long id) {
        Long value = jdbc.query("SELECT parent_id FROM gb2_vehicle_organization WHERE tenant_id=? AND dept_id=?",
                (row, n) -> row.getLong(1), tenant, id).stream().findFirst().orElse(0L);
        return value == null ? 0L : value;
    }

    public List<Vehicle> vehicles(String tenant) {
        return jdbc.query("SELECT id,plate_no,COALESCE(vehicle_org_id,dept_id) FROM gb2_vehicle WHERE tenant_id=? ORDER BY plate_no,id",
                (row, n) -> new Vehicle(row.getString(1), row.getString(2), row.getLong(3)), tenant);
    }

    public Long storageDepartment(String tenant, String vehicle) {
        return jdbc.queryForList("SELECT dept_id FROM gb2_vehicle WHERE tenant_id=? AND id=?",
                Long.class, tenant, vehicle).stream().findFirst().orElse(null);
    }

    public Long sharedStorageDepartment(String tenant) {
        var departments = jdbc.queryForList("SELECT DISTINCT dept_id FROM gb2_vehicle WHERE tenant_id=? LIMIT 2",
                Long.class, tenant);
        return departments.size() == 1 ? departments.getFirst() : null;
    }

    public boolean lockOrganization(String tenant, long id) {
        return !jdbc.queryForList("SELECT dept_id FROM gb2_vehicle_organization WHERE tenant_id=? AND dept_id=? FOR UPDATE",
                Long.class, tenant, id).isEmpty();
    }

    public int rename(RequestIdentity who, long id, String current, String name) {
        return jdbc.update("UPDATE gb2_vehicle_organization SET name=? WHERE tenant_id=? AND dept_id=? AND name=?",
                name, who.tenantId(), id, current);
    }

    public Vehicle lockVehicle(String tenant, String id) {
        return jdbc.query("SELECT id,plate_no,COALESCE(vehicle_org_id,dept_id) FROM gb2_vehicle WHERE tenant_id=? AND id=? FOR UPDATE",
                (row, n) -> new Vehicle(row.getString(1), row.getString(2),row.getLong(3)), tenant, id)
                .stream().findFirst().orElse(null);
    }

    public void transfer(RequestIdentity who, Vehicle vehicle, long target, String transferId) {
        jdbc.update("UPDATE gb2_vehicle SET vehicle_org_id=?,version=version+1 WHERE tenant_id=? AND id=?",
                target, who.tenantId(), vehicle.id());
        jdbc.update("""
                INSERT INTO gb2_vehicle_organization_transfer (id,tenant_id,vehicle_id,from_dept_id,to_dept_id,actor_id)
                VALUES (?,?,?,?,?,?)
                """, transferId, who.tenantId(), vehicle.id(), vehicle.organizationId(), target, who.userId());
    }
}
