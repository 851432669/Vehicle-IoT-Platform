-- 终端修改及删除保留字段快照；与业务操作同一事务。
CREATE TABLE gb2_terminal_audit (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 terminal_id varchar(36) NOT NULL, action varchar(24) NOT NULL, user_id bigint NOT NULL,
 terminal_no varchar(64) NOT NULL, protocol_type varchar(64) NOT NULL,
 resource_version bigint NOT NULL, occurred_at timestamp(6) NOT NULL,
 INDEX ix_terminal_audit_scope(tenant_id,dept_id,terminal_id,occurred_at)
);
