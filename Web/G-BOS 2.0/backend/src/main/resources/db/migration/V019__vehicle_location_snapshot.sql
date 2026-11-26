-- 每车一行最新有效定位读模型；只由定位接入事务维护，不替代 gb2_telemetry 历史事实。
CREATE TABLE gb2_vehicle_location_snapshot (
  tenant_id   varchar(20)   NOT NULL,
  dept_id     bigint        NOT NULL,
  vehicle_id  varchar(36)   NOT NULL,
  event_key   varchar(96)   NOT NULL,
  recorded_at timestamp(6)  NOT NULL,
  longitude   double        NOT NULL,
  latitude    double        NOT NULL,
  speed       double        NOT NULL,
  soc         double        NULL,
  mileage     decimal(18,4) NULL,
  acc_on      boolean       NOT NULL,
  source      varchar(32)   NOT NULL,
  PRIMARY KEY (tenant_id, vehicle_id),
  INDEX ix_location_scope (tenant_id, dept_id)
 ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
