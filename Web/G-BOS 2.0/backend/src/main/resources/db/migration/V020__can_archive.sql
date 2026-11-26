CREATE TABLE gb2_can_archive (
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    vehicle_id VARCHAR(36) NOT NULL,
    protocol_id VARCHAR(36) NOT NULL,
    minute_start TIMESTAMP(6) NOT NULL,
    object_key VARCHAR(250) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    frame_count INT NOT NULL,
    object_bytes INT NOT NULL,
    PRIMARY KEY (tenant_id, dept_id, vehicle_id, protocol_id, minute_start)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;
