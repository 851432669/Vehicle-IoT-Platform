CREATE TABLE IF NOT EXISTS gb2_firmware_organization (
    id CHAR(36) NOT NULL PRIMARY KEY,
    tenant_id VARCHAR(20) NOT NULL,
    parent_id CHAR(36),
    parent_key CHAR(36) GENERATED ALWAYS AS (COALESCE(parent_id, '')) STORED,
    name VARCHAR(60) NOT NULL,
    UNIQUE KEY uk_firmware_org_tenant (tenant_id, id),
    UNIQUE KEY uk_firmware_org_name (tenant_id, parent_key, name),
    CONSTRAINT fk_firmware_org_parent FOREIGN KEY (tenant_id, parent_id)
        REFERENCES gb2_firmware_organization (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gb2_firmware_library (
    id CHAR(36) NOT NULL PRIMARY KEY,
    tenant_id VARCHAR(20) NOT NULL,
    organization_id CHAR(36) NOT NULL,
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
    KEY ix_firmware_catalog (tenant_id, published, uploaded_at, id),
    CONSTRAINT fk_firmware_organization FOREIGN KEY (tenant_id, organization_id)
        REFERENCES gb2_firmware_organization (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
