CREATE TABLE gb2_signal_fact (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, vehicle_id varchar(36) NOT NULL,
 event_key varchar(96) NOT NULL, system_name varchar(64) NOT NULL, recorded_at timestamp(6) NOT NULL,
 source varchar(32) NOT NULL, values_json longtext NOT NULL,
 PRIMARY KEY(tenant_id,vehicle_id,event_key,system_name),
 INDEX ix_signal_query(tenant_id,dept_id,system_name,recorded_at,vehicle_id)
);
