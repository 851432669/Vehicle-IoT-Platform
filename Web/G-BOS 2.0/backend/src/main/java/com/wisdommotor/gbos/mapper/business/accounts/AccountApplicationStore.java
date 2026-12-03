package com.wisdommotor.gbos.mapper.business.accounts;

import com.wisdommotor.gbos.domain.business.accounts.AccountApplications.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.*;
import java.util.UUID;

@Repository
public class AccountApplicationStore {
    private final JdbcTemplate jdbc;

    public AccountApplicationStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Draft(String username, String displayName, String hash, String status) {}

    public void submit(Apply input, String hash) {
        String id = UUID.randomUUID().toString();
        // 已存在的待审申请不被第二次提交覆盖；拒绝后的重新申请获得新的审批编号。
        jdbc.update("""
                INSERT INTO gb2_account_application
                    (id, tenant_id, username, display_name, password_hash, status, requested_at)
                VALUES (?,?,?,?,?,'PENDING',UTC_TIMESTAMP(3)) AS submitted
                ON DUPLICATE KEY UPDATE
                    id=IF(gb2_account_application.status='REJECTED', submitted.id, gb2_account_application.id),
                    display_name=IF(gb2_account_application.status='REJECTED', submitted.display_name, gb2_account_application.display_name),
                    password_hash=IF(gb2_account_application.status='REJECTED', submitted.password_hash, gb2_account_application.password_hash),
                    requested_at=IF(gb2_account_application.status='REJECTED', submitted.requested_at, gb2_account_application.requested_at),
                    reviewed_at=IF(gb2_account_application.status='REJECTED', NULL, gb2_account_application.reviewed_at),
                    reviewer_id=IF(gb2_account_application.status='REJECTED', NULL, gb2_account_application.reviewer_id),
                    status=IF(gb2_account_application.status='REJECTED', 'PENDING', gb2_account_application.status)
                """, id, input.tenantId(), input.username(), input.displayName().strip(), hash);
    }

    public Page list(String tenant, int page, int size) {
        var rows = jdbc.query("""
                SELECT id, username, display_name, status, requested_at, reviewed_at
                FROM gb2_account_application WHERE tenant_id=?
                ORDER BY (status='PENDING') DESC, requested_at DESC, id DESC LIMIT ? OFFSET ?
                """, (r, i) -> new Row(r.getString(1), r.getString(2), r.getString(3), r.getString(4),
                utc(r, "requested_at"), utc(r, "reviewed_at")), tenant, size, (long) (page - 1) * size);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM gb2_account_application WHERE tenant_id=?", Long.class, tenant);
        return new Page(rows, total == null ? 0 : total);
    }

    public Draft lock(String tenant, UUID id) {
        return jdbc.query("""
                SELECT username, display_name, password_hash, status
                FROM gb2_account_application WHERE tenant_id=? AND id=? FOR UPDATE
                """, (r, i) -> new Draft(r.getString(1), r.getString(2), r.getString(3), r.getString(4)),
                tenant, id.toString()).stream().findFirst().orElse(null);
    }

    public void finish(String tenant, UUID id, Decision decision, long reviewer) {
        jdbc.update("""
                UPDATE gb2_account_application
                SET status=?, password_hash=NULL, reviewed_at=UTC_TIMESTAMP(3), reviewer_id=?
                WHERE tenant_id=? AND id=?
                """, decision.name(), reviewer, tenant, id.toString());
    }

    private static Instant utc(ResultSet row, String column) throws SQLException {
        var value = row.getObject(column, LocalDateTime.class);
        return value == null ? null : value.toInstant(ZoneOffset.UTC);
    }
}
