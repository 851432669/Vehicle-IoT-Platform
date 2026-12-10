CREATE TABLE IF NOT EXISTS gb2_firmware_library (
    id CHAR(36) NOT NULL PRIMARY KEY,
    tenant_id VARCHAR(20) NOT NULL,
    name VARCHAR(80) NOT NULL,
    device_model VARCHAR(60) NOT NULL,
    firmware_version VARCHAR(40) NOT NULL,
    file_name VARCHAR(120) NOT NULL,
    file_size INT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    published BOOLEAN NOT NULL,
    uploaded_by BIGINT NOT NULL,
    uploaded_at DATETIME(3) NOT NULL,
    UNIQUE KEY uk_firmware_version (tenant_id, device_model, firmware_version),
    KEY ix_firmware_catalog (tenant_id, published, uploaded_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
