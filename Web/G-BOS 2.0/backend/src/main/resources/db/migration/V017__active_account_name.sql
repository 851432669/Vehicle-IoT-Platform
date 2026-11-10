-- 上线前先核对重复项；此脚本不由应用启动自动执行。
-- SELECT tenant_id,user_name,COUNT(*) FROM sys_user WHERE del_flag='0'
-- GROUP BY tenant_id,user_name HAVING COUNT(*)>1;
-- MySQL 8.4 函数索引允许重复的已删除历史账号，活动账号保持租户内唯一。
CREATE UNIQUE INDEX uk_sys_user_active_name ON sys_user
(tenant_id, (CASE WHEN del_flag = '0' THEN user_name ELSE NULL END));
