CREATE TABLE gb2_can_second (
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    vehicle_id VARCHAR(36) NOT NULL,
    system_name VARCHAR(64) NOT NULL,
    sample_second BIGINT NOT NULL,
    payload MEDIUMBLOB NOT NULL,
    updated_at TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (tenant_id,dept_id,vehicle_id,system_name,sample_second),
    INDEX ix_can_second_query (tenant_id,dept_id,system_name,sample_second,vehicle_id),
    INDEX ix_can_second_age (sample_second)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;

CREATE TABLE gb2_can_second_archive (
    tenant_id VARCHAR(20) NOT NULL,
    dept_id BIGINT NOT NULL,
    vehicle_id VARCHAR(36) NOT NULL,
    system_name VARCHAR(64) NOT NULL,
    bucket_second BIGINT NOT NULL,
    object_key VARCHAR(250) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    present_mask BIGINT NOT NULL,
    source_updated_at TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (tenant_id,dept_id,vehicle_id,system_name,bucket_second),
    INDEX ix_can_second_archive_query (tenant_id,dept_id,system_name,bucket_second,vehicle_id)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;
