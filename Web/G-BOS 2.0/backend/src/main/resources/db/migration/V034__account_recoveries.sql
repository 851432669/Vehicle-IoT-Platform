CREATE TABLE IF NOT EXISTS gb2_account_recovery (
    id CHAR(36) NOT NULL PRIMARY KEY,
    tenant_id VARCHAR(20) NOT NULL,
    account_id BIGINT NOT NULL,
    username VARCHAR(30) NOT NULL,
    status VARCHAR(12) NOT NULL,
    requested_at DATETIME(3) NOT NULL,
    reviewed_at DATETIME(3),
    reviewer_id BIGINT,
    pending_account_id BIGINT GENERATED ALWAYS AS (CASE WHEN status='PENDING' THEN account_id END) STORED,
    UNIQUE KEY uk_account_recovery_pending (tenant_id, pending_account_id),
    KEY ix_account_recovery_time (tenant_id, requested_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
