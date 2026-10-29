-- 独立2.0库手动迁移；禁止在现有G-BOS库执行。
CREATE TABLE gb2_alarm (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL,
 vehicle_id varchar(36) NOT NULL, event_state varchar(20) NOT NULL,
 handle_state varchar(24) NOT NULL, version bigint NOT NULL DEFAULT 0,
 started_at timestamp(6) NOT NULL, ended_at timestamp(6) NULL,
 INDEX idx_alarm_scope (tenant_id,dept_id,vehicle_id,started_at)
);
CREATE TABLE gb2_alarm_handling (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, alarm_id varchar(36) NOT NULL,
 user_id bigint NOT NULL, target_state varchar(24) NOT NULL, reason varchar(1000) NOT NULL,
 handled_at timestamp(6) NOT NULL, INDEX idx_handling_scope(tenant_id,alarm_id,handled_at)
);
