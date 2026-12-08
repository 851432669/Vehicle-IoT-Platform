-- Organizations under different parents may have the same display name.
ALTER TABLE gb2_vehicle_organization ADD COLUMN parent_id BIGINT NOT NULL DEFAULT 0;

UPDATE gb2_vehicle_organization o SET parent_id=COALESCE((
  SELECT d.parent_id FROM sys_dept d WHERE d.tenant_id=o.tenant_id AND d.dept_id=o.dept_id
),0);

CREATE UNIQUE INDEX uq_vehicle_organization_sibling ON gb2_vehicle_organization (tenant_id,parent_id,name);
ALTER TABLE gb2_vehicle_organization DROP INDEX uq_vehicle_organization_name;
