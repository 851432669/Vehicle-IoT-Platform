-- Synthetic development state only; no real vehicle or account credentials.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS gbos_simulation_state (
  tenant_id varchar(20) NOT NULL PRIMARY KEY,
  payload json NOT NULL,
  updated_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,is_frame,is_cache,menu_type,visible,status,perms,icon,create_time)
VALUES(910000,'G-BOS模拟业务',0,90,'gbos-simulation',1,0,'M','1','0','','chart',NOW()),
      (910001,'查看模拟业务',910000,1,'#',1,0,'F','1','0','gbos:simulation:read','',NOW()),
      (910002,'维护模拟业务',910000,2,'#',1,0,'F','1','0','gbos:simulation:write','',NOW())
ON DUPLICATE KEY UPDATE menu_id=VALUES(menu_id);
