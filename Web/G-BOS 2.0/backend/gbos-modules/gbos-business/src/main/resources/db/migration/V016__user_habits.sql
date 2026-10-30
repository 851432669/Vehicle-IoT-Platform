-- 个人习惯按可信租户、部门和用户隔离；原子UPSERT不需要JVM共享锁。
CREATE TABLE gb2_user_habit (
 tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, user_id bigint NOT NULL,
 position_refresh int NOT NULL, alarm_refresh int NOT NULL,
 vehicle_display varchar(16) NOT NULL, map_provider varchar(16) NOT NULL,
 PRIMARY KEY(tenant_id,dept_id,user_id)
);
