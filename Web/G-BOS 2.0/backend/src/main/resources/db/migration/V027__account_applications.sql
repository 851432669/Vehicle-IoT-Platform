CREATE TABLE IF NOT EXISTS gb2_account_application (
    id CHAR(36) NOT NULL PRIMARY KEY,
    tenant_id VARCHAR(20) NOT NULL,
    username VARCHAR(30) NOT NULL,
    display_name VARCHAR(30) NOT NULL,
    password_hash VARCHAR(60),
    status VARCHAR(12) NOT NULL,
    requested_at DATETIME(3) NOT NULL,
    reviewed_at DATETIME(3),
    reviewer_id BIGINT,
    UNIQUE KEY uk_account_application_tenant_name (tenant_id, username),
    KEY ix_account_application_time (tenant_id, requested_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
