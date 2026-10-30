CREATE TABLE gb2_rule_runtime (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, vehicle_id varchar(36) NOT NULL,
 rule_id varchar(36) NOT NULL, state_json longtext NOT NULL,
 PRIMARY KEY(tenant_id,vehicle_id,rule_id), INDEX ix_runtime_scope(tenant_id,dept_id,vehicle_id)
);
