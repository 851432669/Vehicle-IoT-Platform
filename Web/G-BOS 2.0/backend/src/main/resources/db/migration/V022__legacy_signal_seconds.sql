CREATE TABLE IF NOT EXISTS gb2_signal_legacy_second (
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    system_name VARCHAR(64) NOT NULL,
    sample_second BIGINT NOT NULL,
    vehicle_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (tenant_id,dept_id,system_name,sample_second,vehicle_id)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;
