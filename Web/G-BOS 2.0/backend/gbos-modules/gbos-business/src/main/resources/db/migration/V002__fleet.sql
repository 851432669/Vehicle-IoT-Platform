-- 在独立2.0业务库中手动执行，不在程序启动时自动迁移。
CREATE TABLE gb2_vehicle (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 vin varchar(64) NOT NULL, plate_no varchar(64) NOT NULL, energy_type varchar(32) NOT NULL,
 version bigint NOT NULL DEFAULT 0, UNIQUE KEY uq_vehicle_vin(tenant_id,vin), INDEX ix_vehicle_scope(tenant_id,dept_id)
);
CREATE TABLE gb2_terminal (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 terminal_no varchar(64) NOT NULL, protocol_type varchar(64) NOT NULL, version bigint NOT NULL DEFAULT 0,
 UNIQUE KEY uq_terminal_no(tenant_id,terminal_no)
);
CREATE TABLE gb2_binding (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 vehicle_id varchar(36) NOT NULL, terminal_id varchar(36) NOT NULL,
 starts_at timestamp(6) NOT NULL, ends_at timestamp(6) NULL,
 INDEX ix_binding_overlap(tenant_id,terminal_id,starts_at,ends_at)
);
