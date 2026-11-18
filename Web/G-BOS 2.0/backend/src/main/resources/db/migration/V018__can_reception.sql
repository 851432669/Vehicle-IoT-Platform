-- CAN原始帧与服务端最后接收快照；需按现有流程显式迁移，不在启动时改库。
CREATE TABLE gb2_can_frame (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, vehicle_id varchar(36) NOT NULL,
 event_key varchar(96) NOT NULL, protocol_id varchar(36) NOT NULL,
 can_id bigint NOT NULL, channel varchar(16) NOT NULL, terminal_id varchar(36) NULL,
 recorded_at timestamp(6) NOT NULL, received_at timestamp(6) NOT NULL,
 source varchar(32) NOT NULL, data_hex varchar(128) NOT NULL, decoded_json longtext NOT NULL,
 PRIMARY KEY(tenant_id,vehicle_id,event_key),
 INDEX ix_can_received(tenant_id,dept_id,vehicle_id,received_at),
 INDEX ix_can_protocol(tenant_id,dept_id,protocol_id)
);
CREATE TABLE gb2_vehicle_reception (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, vehicle_id varchar(36) NOT NULL,
 received_at timestamp(6) NOT NULL, recorded_at timestamp(6) NOT NULL,
 source varchar(32) NOT NULL,
 PRIMARY KEY(tenant_id,vehicle_id),
 INDEX ix_reception_scope(tenant_id,dept_id,received_at)
);
