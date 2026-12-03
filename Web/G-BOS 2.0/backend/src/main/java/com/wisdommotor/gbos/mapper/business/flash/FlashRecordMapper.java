package com.wisdommotor.gbos.mapper.business.flash;

import com.wisdommotor.gbos.domain.business.flash.FlashRecords.*;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

/** 以组织、账号和事件号保存原始摘要，允许因超时重复提交。 */
@Repository
public class FlashRecordMapper {
    private final NamedParameterJdbcTemplate jdbc;

    public FlashRecordMapper(DataSource source) {
        jdbc = new NamedParameterJdbcTemplate(source);
    }

    public void save(RequestIdentity actor, String username, Upload upload) {
        var values = scope(actor)
                .addValue("eventId", upload.eventId().toString())
                .addValue("operator", username)
                .addValue("uid", upload.deviceUid())
                .addValue("firmware", upload.firmwareName())
                .addValue("sha", upload.firmwareSha256())
                .addValue("version", upload.firmwareVersion())
                .addValue("adapter", upload.canAdapter())
                .addValue("channel", upload.canChannel())
                .addValue("bitrate", upload.canBitrate())
                .addValue("computer", upload.computerId())
                .addValue("result", upload.result().name())
                .addValue("error", upload.errorMessage())
                .addValue("duration", upload.durationSeconds())
                .addValue("started", utc(upload.startedAt()))
                .addValue("completed", utc(upload.completedAt()))
                .addValue("received", utc(Instant.now()));
        jdbc.update("""
                INSERT INTO gb2_flash_record (
                    tenant_id, dept_id, user_id, event_id, operator_name, device_uid,
                    firmware_name, firmware_sha256, firmware_version, can_adapter, can_channel,
                    can_bitrate, computer_id, result, error_message, duration_seconds,
                    started_at_utc, completed_at_utc, received_at_utc
                ) VALUES (
                    :tenant, :dept, :user, :eventId, :operator, :uid,
                    :firmware, :sha, :version, :adapter, :channel, :bitrate, :computer,
                    :result, :error, :duration, :started, :completed, :received
                ) ON DUPLICATE KEY UPDATE event_id = gb2_flash_record.event_id
                """, values);
    }

    public Page list(RequestIdentity actor, boolean administrator, int page, int size,
                     String account, Instant fromInclusive, Instant toExclusive) {
        var values = scope(actor).addValue("size", size).addValue("offset", (long) (page - 1) * size);
        String where = visibleScope(administrator);
        if (account != null && !account.isBlank()) {
            where += " AND operator_name=:operator";
            values.addValue("operator", account);
        }
        if (fromInclusive != null) {
            where += " AND started_at_utc>=:fromDate";
            values.addValue("fromDate", utc(fromInclusive));
        }
        if (toExclusive != null) {
            where += " AND started_at_utc<:toDate";
            values.addValue("toDate", utc(toExclusive));
        }
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM gb2_flash_record" + where, values, Long.class);
        var rows = jdbc.query("""
                SELECT event_id, operator_name, device_uid, firmware_name, firmware_version,
                       firmware_sha256, result, error_message, duration_seconds,
                       started_at_utc, completed_at_utc FROM gb2_flash_record
                """ + where + " ORDER BY started_at_utc DESC, event_id DESC, user_id DESC LIMIT :size OFFSET :offset",
                values, (row, index) -> new Row(
                        row.getString("event_id"), row.getString("operator_name"), row.getString("device_uid"),
                        row.getString("firmware_name"), row.getString("firmware_version"), row.getString("firmware_sha256"),
                        Result.valueOf(row.getString("result")), row.getString("error_message"),
                        row.getObject("duration_seconds", Double.class),
                        row.getObject("started_at_utc", LocalDateTime.class).toInstant(ZoneOffset.UTC),
                        row.getObject("completed_at_utc", LocalDateTime.class).toInstant(ZoneOffset.UTC)));
        return new Page(rows, total == null ? 0 : total, page, size);
    }

    public List<String> accounts(RequestIdentity actor, boolean administrator) {
        return jdbc.queryForList("SELECT DISTINCT operator_name FROM gb2_flash_record"
                + visibleScope(administrator) + " ORDER BY operator_name", scope(actor), String.class);
    }

    private static String visibleScope(boolean administrator) {
        return " WHERE tenant_id=:tenant AND dept_id=:dept" + (administrator ? "" : " AND user_id=:user");
    }

    private static MapSqlParameterSource scope(RequestIdentity actor) {
        return new MapSqlParameterSource()
                .addValue("tenant", actor.tenantId()).addValue("dept", actor.deptId()).addValue("user", actor.userId());
    }

    private static LocalDateTime utc(Instant instant) {
        return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
