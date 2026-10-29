-- 车辆修改及删除保留字段快照；与业务操作同一事务。
CREATE TABLE gb2_vehicle_audit (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 vehicle_id varchar(36) NOT NULL, action varchar(24) NOT NULL, user_id bigint NOT NULL,
 vin varchar(64) NOT NULL, plate_no varchar(64) NOT NULL, energy_type varchar(32) NOT NULL,
 resource_version bigint NOT NULL, occurred_at timestamp(6) NOT NULL,
 INDEX ix_vehicle_audit_scope(tenant_id,dept_id,vehicle_id,occurred_at)
);
