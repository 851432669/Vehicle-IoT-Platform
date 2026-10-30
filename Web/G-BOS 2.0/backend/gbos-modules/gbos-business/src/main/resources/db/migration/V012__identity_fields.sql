-- 在独立GBOS2基础认证表完成初始化后执行；不改变角色数据范围或现有组织主键。
ALTER TABLE sys_dept ADD COLUMN country varchar(64) NULL;
ALTER TABLE sys_dept ADD COLUMN time_zone varchar(64) NULL;
ALTER TABLE sys_dept ADD COLUMN organization_code varchar(64) NULL;
ALTER TABLE sys_role ADD COLUMN access_type varchar(16) NOT NULL DEFAULT 'WEB';
