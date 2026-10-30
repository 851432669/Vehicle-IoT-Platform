-- TASK-043：仅供独立GBOS2数据库人工审阅执行；JSON扩展字段不替代受索引的业务键。
ALTER TABLE gb2_vehicle MODIFY COLUMN vin varchar(64) NULL;
ALTER TABLE gb2_vehicle_audit MODIFY COLUMN vin varchar(64) NULL;
ALTER TABLE gb2_vehicle ADD CONSTRAINT uq_vehicle_plate UNIQUE(tenant_id,plate_no);
CREATE TABLE gb2_vehicle_profile (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_vehicle_profile_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_vehicle_profile_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_vehicle_profile_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_terminal_profile (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_terminal_profile_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_terminal_profile_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_terminal_profile_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_employee (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_employee_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_employee_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_employee_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_maintenance (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_maintenance_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_maintenance_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_maintenance_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_reminder_policy (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_reminder_policy_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_reminder_policy_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_reminder_policy_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_vehicle_setting (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_vehicle_setting_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_vehicle_setting_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_vehicle_setting_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_alarm_rule (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_alarm_rule_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_alarm_rule_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_alarm_rule_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_platform_rule (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_platform_rule_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_platform_rule_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_platform_rule_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_fence (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_fence_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_fence_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_fence_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_protocol_registry (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 kind varchar(32) NOT NULL, vehicle_id varchar(36) NULL, natural_key varchar(128) NULL,
 occurred_at timestamp(6) NOT NULL, version bigint NOT NULL DEFAULT 0, values_json longtext NOT NULL,
 UNIQUE KEY uq_protocol_registry_key(tenant_id,dept_id,kind,natural_key),
 INDEX ix_protocol_registry_scope(tenant_id,dept_id,kind,occurred_at,id),
 INDEX ix_protocol_registry_vehicle(tenant_id,vehicle_id)
);
