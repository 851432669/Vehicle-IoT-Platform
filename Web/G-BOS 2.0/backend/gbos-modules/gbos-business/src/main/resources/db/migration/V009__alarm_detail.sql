ALTER TABLE gb2_alarm ADD COLUMN handling_method varchar(16) NULL;
CREATE TABLE gb2_alarm_detail (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, vehicle_id varchar(36) NOT NULL,
 event_key varchar(96) NOT NULL, event_type varchar(64) NOT NULL, event_level int NOT NULL,
 speed double NOT NULL, description varchar(1000) NULL, source varchar(32) NOT NULL, risk varchar(32) NULL, fault_code varchar(64) NULL,
 UNIQUE KEY uq_alarm_source_event(tenant_id,vehicle_id,event_key),
 INDEX ix_alarm_type(tenant_id,dept_id,event_type,event_level)
);
