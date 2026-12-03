CREATE TABLE IF NOT EXISTS gb2_support_ticket (
    id CHAR(36) NOT NULL PRIMARY KEY,
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    owner_id BIGINT NOT NULL,
    username VARCHAR(64) NOT NULL,
    subject VARCHAR(100) NOT NULL,
    category VARCHAR(16) NOT NULL,
    priority VARCHAR(8) NOT NULL,
    description VARCHAR(200) NOT NULL,
    status VARCHAR(12) NOT NULL,
    unread BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    KEY ix_support_owner (tenant_id, dept_id, owner_id, updated_at),
    KEY ix_support_review (tenant_id, dept_id, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gb2_support_reply (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ticket_id CHAR(36) NOT NULL,
    author_id BIGINT NOT NULL,
    author_username VARCHAR(64) NOT NULL,
    message VARCHAR(2000) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    KEY ix_support_reply_ticket (ticket_id, id),
    CONSTRAINT fk_support_reply_ticket FOREIGN KEY (ticket_id) REFERENCES gb2_support_ticket(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
