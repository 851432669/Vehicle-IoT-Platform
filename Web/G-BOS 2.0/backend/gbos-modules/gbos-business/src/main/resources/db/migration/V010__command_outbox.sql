CREATE TABLE gb2_command_batch (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, user_id bigint NOT NULL,
 request_key varchar(96) NOT NULL, request_json longtext NOT NULL,
 PRIMARY KEY(tenant_id,dept_id,user_id,request_key)
);
CREATE TABLE gb2_command (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, user_id bigint NOT NULL,
 vehicle_id varchar(36) NOT NULL, request_key varchar(96) NOT NULL, command_type varchar(32) NOT NULL,
 payload_json longtext NOT NULL, send_state varchar(24) NOT NULL, execution_state varchar(24) NOT NULL,
 lease_token varchar(36) NULL, lease_until timestamp(6) NULL, result_detail varchar(1000) NULL,
 version bigint NOT NULL DEFAULT 0, created_at timestamp(6) NOT NULL,
 UNIQUE KEY uq_command_request(tenant_id,dept_id,user_id,request_key,vehicle_id),
 INDEX ix_command_queue(tenant_id,dept_id,send_state,created_at,id),
 INDEX ix_command_vehicle(tenant_id,vehicle_id)
);
