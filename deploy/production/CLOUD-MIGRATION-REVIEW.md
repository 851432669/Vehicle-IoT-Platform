# 云端账号索引与模拟数据启用确认

日期：2026-11-09。目标仅为43.153.10.54服务器上的gbos-production MySQL应用库gbos2，网站应用尚未启动。

已核对：云端账号1个、活动账号重名0组；车辆/终端/绑定各100条。100个模拟记录文件长度匹配，清单共360万记录。
云端备份`/opt/gbos/shared/backups/pre-v017-20261109/database.sql.gz`已完成gzip及SHA256校验；原导入包也保留。

拟人工执行已有V017迁移，为同租户活动账号增加唯一索引，防止并发创建重名账号：

```sql
CREATE UNIQUE INDEX uk_sys_user_active_name ON sys_user
(tenant_id, (CASE WHEN del_flag = '0' THEN user_name ELSE NULL END));
```

不删除或修改账号记录。索引创建会对该表取得DDL锁；当前只有一个账号且无运行应用，预计影响有限。
如需退回这项变更，在应用停止写账号的前提下人工执行：

```sql
DROP INDEX uk_sys_user_active_name ON sys_user;
```

另外将服务器`/opt/gbos/shared/private/web.env`中的`GBOS2_SIMULATION_ENABLED`从false改为true，使已恢复的模拟数据在后续启动的网站中启用。
回退只需恢复false并重建web容器。此项配置本身不启动或公开应用，不影响本机账号或记录。

自动审批要求单独确认上述SQL及配置变更；用户已于2026-11-10明确批准，已执行并核对V017_ready=1、模拟开关=true。它们不会由应用启动或日常发布脚本自动运行。
