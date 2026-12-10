package com.wisdommotor.gbos.mapper.business.flash;

import com.wisdommotor.gbos.domain.business.flash.FirmwareLibrary.Entry;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public class FirmwareLibraryMapper {
    private static final String SELECT = """
            SELECT id, name, device_model, firmware_version, file_name, file_size, sha256, published, uploaded_at, organization_id
              FROM gb2_firmware_library WHERE tenant_id=:tenant
            """;
    private static final RowMapper<Entry> ENTRY = (row, index) -> new Entry(
            UUID.fromString(row.getString("id")), row.getString("name"), row.getString("device_model"),
            row.getString("firmware_version"), row.getString("file_name"), row.getInt("file_size"),
            row.getString("sha256"), row.getBoolean("published"),
            row.getObject("uploaded_at", LocalDateTime.class).toInstant(ZoneOffset.UTC),
            UUID.fromString(row.getString("organization_id")), "");

    private final NamedParameterJdbcTemplate jdbc;

    public FirmwareLibraryMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    public List<Entry> list(String tenant, boolean publishedOnly, int offset, List<String> organizations) {
        var values = new MapSqlParameterSource("tenant", tenant).addValue("offset", offset);
        String filter = "";
        if (!organizations.isEmpty()) {
            filter = " AND organization_id IN (:organizations)";
            values.addValue("organizations", organizations);
        }
        return jdbc.query(SELECT + (publishedOnly ? " AND published=TRUE" : "")
                        + filter + " ORDER BY uploaded_at DESC, id DESC LIMIT 51 OFFSET :offset", values, ENTRY);
    }

    public Optional<Entry> published(String tenant, UUID id) {
        return jdbc.query(SELECT + " AND id=:id AND published=TRUE", scope(tenant, id), ENTRY).stream().findFirst();
    }

    public Optional<Entry> version(String tenant, String model, String version) {
        return jdbc.query(SELECT + " AND device_model=:model AND firmware_version=:version",
                new MapSqlParameterSource("tenant", tenant).addValue("model", model).addValue("version", version),
                ENTRY).stream().findFirst();
    }

    public void insertIfAbsent(String tenant, Long user, Entry entry) {
        jdbc.update("""
                INSERT INTO gb2_firmware_library (id, tenant_id, organization_id, name, device_model, firmware_version,
                    file_name, file_size, sha256, published, uploaded_by, uploaded_at)
                VALUES (:id,:tenant,:organization,:name,:model,:version,:fileName,:size,:sha,TRUE,:user,:time)
                ON DUPLICATE KEY UPDATE id=gb2_firmware_library.id
                """, scope(tenant, entry.id()).addValue("user", user).addValue("name", entry.name())
                .addValue("organization", entry.organizationId().toString())
                .addValue("model", entry.deviceModel()).addValue("version", entry.version())
                .addValue("fileName", entry.fileName()).addValue("size", entry.size())
                .addValue("sha", entry.sha256()).addValue("time", LocalDateTime.ofInstant(entry.uploadedAt(), ZoneOffset.UTC)));
    }

    public boolean publish(String tenant, UUID id, boolean published) {
        return jdbc.update("""
                UPDATE gb2_firmware_library SET published=:published WHERE tenant_id=:tenant AND id=:id
                """, scope(tenant, id).addValue("published", published)) > 0
                || !jdbc.query(SELECT + " AND id=:id", scope(tenant, id), ENTRY).isEmpty();
    }

    public boolean update(String tenant, UUID id, String name, UUID organization) {
        return jdbc.update("""
                UPDATE gb2_firmware_library SET name=:name, organization_id=:organization
                WHERE tenant_id=:tenant AND id=:id
                """, scope(tenant, id).addValue("name", name).addValue("organization", organization.toString())) > 0
                || !jdbc.query(SELECT + " AND id=:id", scope(tenant, id), ENTRY).isEmpty();
    }

    private static MapSqlParameterSource scope(String tenant, UUID id) {
        return new MapSqlParameterSource("tenant", tenant).addValue("id", id.toString());
    }
}
