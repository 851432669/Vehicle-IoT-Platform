CREATE TABLE gb2_operation_log (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 user_id bigint NOT NULL, category varchar(32) NOT NULL, resource_id varchar(36) NOT NULL,
 action varchar(32) NOT NULL, occurred_at timestamp(6) NOT NULL, values_json longtext NOT NULL,
 INDEX ix_operation_scope(tenant_id,dept_id,category,occurred_at,id)
);
