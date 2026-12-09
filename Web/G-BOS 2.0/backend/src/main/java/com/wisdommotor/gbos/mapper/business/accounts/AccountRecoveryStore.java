package com.wisdommotor.gbos.mapper.business.accounts;

import com.wisdommotor.gbos.domain.business.accounts.AccountApplications.Decision;
import com.wisdommotor.gbos.domain.business.accounts.AccountApplications.Page;
import com.wisdommotor.gbos.domain.business.accounts.AccountApplications.Row;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class AccountRecoveryStore {
    private final JdbcTemplate jdbc;

    public record Draft(long accountId, String status) {}

    public void submit(String tenant, long account, String username) {
        jdbc.update("""
                INSERT INTO gb2_account_recovery
                    (id, tenant_id, account_id, username, status, requested_at)
                VALUES (?,?,?,?,'PENDING',UTC_TIMESTAMP(3))
                ON DUPLICATE KEY UPDATE id=gb2_account_recovery.id
                """, UUID.randomUUID().toString(), tenant, account, username);
    }

    public Page list(String tenant, int page, int size) {
        var rows = jdbc.query("""
                SELECT id, username, status, requested_at, reviewed_at
                FROM gb2_account_recovery WHERE tenant_id=?
                ORDER BY (status='PENDING') DESC, requested_at DESC, id DESC LIMIT ? OFFSET ?
                """, (r, i) -> new Row(r.getString("id"), r.getString("username"), "", r.getString("status"),
                utc(r, "requested_at"), utc(r, "reviewed_at")), tenant, size, (long) (page - 1) * size);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM gb2_account_recovery WHERE tenant_id=?", Long.class, tenant);
        return new Page(rows, total == null ? 0 : total);
    }

    public Draft lock(String tenant, UUID id) {
        return jdbc.query("""
                SELECT account_id, status FROM gb2_account_recovery WHERE tenant_id=? AND id=? FOR UPDATE
                """, (r, i) -> new Draft(r.getLong("account_id"), r.getString("status")),
                tenant, id.toString()).stream().findFirst().orElse(null);
    }

    public void finish(String tenant, UUID id, Decision decision, long reviewer) {
        jdbc.update("""
                UPDATE gb2_account_recovery SET status=?, reviewed_at=UTC_TIMESTAMP(3), reviewer_id=?
                WHERE tenant_id=? AND id=?
                """, decision.name(), reviewer, tenant, id.toString());
    }

    private static Instant utc(ResultSet row, String column) throws SQLException {
        var value = row.getObject(column, LocalDateTime.class);
        return value == null ? null : value.toInstant(ZoneOffset.UTC);
    }
}
