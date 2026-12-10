package com.wisdommotor.gbos.mapper.business.flash;

import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.Organization;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.util.List;
import java.util.UUID;

@Repository
public class FirmwareOrganizationMapper {
    private final NamedParameterJdbcTemplate jdbc;

    public FirmwareOrganizationMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    public List<Organization> list(String tenant) {
        return jdbc.query("""
                SELECT id, parent_id, name FROM gb2_firmware_organization WHERE tenant_id=:tenant
                ORDER BY name, id
                """, new MapSqlParameterSource("tenant", tenant), (row, index) -> {
            String parent = row.getString("parent_id");
            return new Organization(UUID.fromString(row.getString("id")),
                    parent == null ? null : UUID.fromString(parent), row.getString("name"));
        });
    }

    public void insert(String tenant, Organization organization) {
        jdbc.update("""
                INSERT INTO gb2_firmware_organization (id, tenant_id, parent_id, name)
                VALUES (:id,:tenant,:parent,:name)
                """, values(tenant, organization.id(), organization.name())
                .addValue("parent", organization.parentId() == null ? null : organization.parentId().toString()));
    }

    public void rename(String tenant, UUID id, String name) {
        jdbc.update("""
                UPDATE gb2_firmware_organization SET name=:name WHERE tenant_id=:tenant AND id=:id
                """, values(tenant, id, name));
    }

    private static MapSqlParameterSource values(String tenant, UUID id, String name) {
        return new MapSqlParameterSource("tenant", tenant).addValue("id", id.toString()).addValue("name", name);
    }
}
