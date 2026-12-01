-- 工单数据和逐车授权。权限目录登记后，按岗位显式分配给角色。
CREATE TABLE IF NOT EXISTS gb2_repair_vehicle_access (
  tenant_id VARCHAR(20) /*!40100 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ NOT NULL,
  dept_id BIGINT NOT NULL, user_id BIGINT NOT NULL,
  vehicle_id VARCHAR(64) /*!40100 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ NOT NULL,
  granted_by BIGINT NOT NULL,
  granted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_id,dept_id,user_id,vehicle_id)
);

CREATE TABLE IF NOT EXISTS gb2_repair_work_order (
  id CHAR(36) NOT NULL,
  tenant_id VARCHAR(20) /*!40100 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ NOT NULL,
  dept_id BIGINT NOT NULL,
  alarm_id VARCHAR(64) /*!40100 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ NOT NULL,
  vehicle_id VARCHAR(64) /*!40100 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ NOT NULL,
  fault_code VARCHAR(64) /*!40100 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ NOT NULL,
  simulated TINYINT NOT NULL, subsystem VARCHAR(64) NOT NULL, alarm_at DATETIME(3) NOT NULL,
  repeat_count BIGINT NOT NULL, evidence_count INT NOT NULL,
  assignee_id BIGINT NOT NULL, opened_by BIGINT NOT NULL, status VARCHAR(24) NOT NULL,
  active_marker TINYINT, version BIGINT NOT NULL DEFAULT 0,
  opened_at DATETIME(3) NOT NULL, repaired_at DATETIME(3), closed_at DATETIME(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_repair_alarm (tenant_id,dept_id,alarm_id),
  UNIQUE KEY uk_repair_active (tenant_id,dept_id,vehicle_id,fault_code,simulated,active_marker),
  KEY ix_repair_team (tenant_id,dept_id,status,opened_at),
  KEY ix_repair_assignee (tenant_id,dept_id,assignee_id,opened_at)
);

CREATE TABLE IF NOT EXISTS gb2_repair_work_log (
  order_id CHAR(36) NOT NULL, version BIGINT NOT NULL, actor_id BIGINT NOT NULL,
  action VARCHAR(24) NOT NULL, note VARCHAR(2000) NOT NULL, happened_at DATETIME(3) NOT NULL,
  PRIMARY KEY (order_id,version),
  FOREIGN KEY (order_id) REFERENCES gb2_repair_work_order(id)
);

INSERT INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,menu_type,visible,status,perms,icon) VALUES
(92000037,'查看维修工单',92000000,37,'#','F','1','0','gbos2:workorder:read','#'),
(92000038,'派发维修工单',92000000,38,'#','F','1','0','gbos2:workorder:dispatch','#'),
(92000039,'记录维修结果',92000000,39,'#','F','1','0','gbos2:workorder:repair','#'),
(92000040,'复查维修工单',92000000,40,'#','F','1','0','gbos2:workorder:review','#'),
(92000041,'管理维修车辆范围',92000000,41,'#','F','1','0','gbos2:workorder:scope','#')
ON DUPLICATE KEY UPDATE menu_id=sys_menu.menu_id;
