CREATE TABLE IF NOT EXISTS gb2_can_archived_event (
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    vehicle_id VARCHAR(36) NOT NULL,
    event_key VARCHAR(96) NOT NULL,
    protocol_id VARCHAR(36) NOT NULL,
    minute_start TIMESTAMP(6) NOT NULL,
    fingerprint BINARY(32) NOT NULL,
    PRIMARY KEY (tenant_id, vehicle_id, event_key)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;
