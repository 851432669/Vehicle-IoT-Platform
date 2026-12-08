-- A vehicle's business organization can change independently of its telemetry partition.
-- NULL uses the existing organization for vehicles registered before this migration.
ALTER TABLE gb2_vehicle ADD COLUMN vehicle_org_id BIGINT NULL;
CREATE INDEX ix_vehicle_organization_membership ON gb2_vehicle (tenant_id,vehicle_org_id);
