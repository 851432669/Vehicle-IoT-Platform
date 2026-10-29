-- Local platform navigation only; no auth or business schema changes.
SET NAMES utf8mb4;
START TRANSACTION;
-- Only remove the inherited official-site record, never arbitrary user links.
UPDATE sys_tenant_package
SET menu_ids = TRIM(BOTH ',' FROM REPLACE(CONCAT(',', menu_ids, ','), ',4,', ','))
WHERE FIND_IN_SET('4', menu_ids)
  AND EXISTS (SELECT 1 FROM sys_menu WHERE menu_id=4
              AND path='https://gitee.com/dromara/RuoYi-Vue-Plus');
DELETE rm FROM sys_role_menu rm JOIN sys_menu m ON rm.menu_id=m.menu_id
WHERE m.menu_id=4 AND m.path='https://gitee.com/dromara/RuoYi-Vue-Plus';
DELETE FROM sys_menu WHERE menu_id=4
AND path='https://gitee.com/dromara/RuoYi-Vue-Plus';
-- Preserve optional console modules, but keep unconfigured entries disabled.
UPDATE sys_menu SET status='1', visible='1'
WHERE (menu_id=117 AND component='monitor/admin/index')
   OR (menu_id=120 AND component='monitor/snailjob/index');
COMMIT;
