-- Vehicle organization labels and history access are independent of personnel departments.
-- dept_id is the existing data partition key. Older fleets retain their current partition.
CREATE TABLE IF NOT EXISTS gb2_vehicle_organization (
  tenant_id VARCHAR(20) NOT NULL,
  dept_id BIGINT NOT NULL,
  name VARCHAR(30) NOT NULL,
  PRIMARY KEY (tenant_id,dept_id),
  UNIQUE KEY uq_vehicle_organization_name (tenant_id,name)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;

CREATE TABLE IF NOT EXISTS gb2_vehicle_organization_reader (
  tenant_id VARCHAR(20) NOT NULL,
  dept_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  PRIMARY KEY (tenant_id,dept_id,user_id),
  INDEX ix_vehicle_organization_reader (tenant_id,user_id,dept_id),
  FOREIGN KEY (tenant_id,dept_id) REFERENCES gb2_vehicle_organization (tenant_id,dept_id)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;

CREATE TABLE IF NOT EXISTS gb2_vehicle_organization_transfer (
  id VARCHAR(36) PRIMARY KEY,
  tenant_id VARCHAR(20) NOT NULL,
  vehicle_id VARCHAR(36) NOT NULL,
  from_dept_id BIGINT NOT NULL,
  to_dept_id BIGINT NOT NULL,
  actor_id BIGINT NOT NULL,
  transferred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX ix_vehicle_organization_transfer (tenant_id,vehicle_id,transferred_at)
) /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;

INSERT IGNORE INTO gb2_vehicle_organization (tenant_id,dept_id,name)
SELECT DISTINCT v.tenant_id,v.dept_id,
       CONCAT('车队 ',v.dept_id)
FROM gb2_vehicle v;
