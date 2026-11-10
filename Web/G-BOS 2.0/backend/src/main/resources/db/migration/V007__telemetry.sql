-- 受信接入服务写入；时间统一UTC，区间使用[from,to)，源事件键防止重传重复计数。
CREATE TABLE gb2_telemetry (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, vehicle_id varchar(36) NOT NULL,
 event_key varchar(96) NOT NULL, recorded_at timestamp(6) NOT NULL,
 longitude double NOT NULL, latitude double NOT NULL, speed double NOT NULL, soc double NULL,
 mileage decimal(18,4) NULL, consumed_kwh decimal(18,4) NULL, charged_kwh decimal(18,4) NULL,
 acc_on boolean NOT NULL, ac_on boolean NOT NULL, set_temperature double NULL, cabin_temperature double NULL,
 valid boolean NOT NULL, drift boolean NOT NULL, source varchar(32) NOT NULL, signals_json longtext NOT NULL,
 PRIMARY KEY(tenant_id,vehicle_id,event_key),
 INDEX ix_telemetry_vehicle_time(tenant_id,dept_id,vehicle_id,recorded_at,event_key),
 INDEX ix_telemetry_scope_time(tenant_id,dept_id,recorded_at,vehicle_id)
);
CREATE TABLE gb2_user_vehicle (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, user_id bigint NOT NULL,
 vehicle_id varchar(36) NOT NULL, favorite boolean NOT NULL DEFAULT false, group_name varchar(64) NOT NULL DEFAULT '',
 PRIMARY KEY(tenant_id,user_id,vehicle_id)
);
