# TASK-055 P1目录归并与G-BOS Docker整理（2026-11-09）

状态：已完成。用户两次逐项确认了旧源码/产物及补充临时文件清单。保留CAN/VCU、n8n及其他独立Docker项目。

## 当前唯一入口

实际源码现在位于E:/Projects/IDEA_Projects/P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend。
之前重构位于另一个工作区，主项目仍是旧副本，这是IDEA仍显示gbos-admin等模块的原因。
当前是单pom、src/main/java/com/wisdommotor/gbos，controller/service/mapper/domain/config及共享common包；无admin/extend/modules子工程。
IDEA打开该pom.xml并重新加载Maven，SDK21，运行com.wisdommotor.gbos.GbosApplication。
已写入当前后端的IDEA Maven配置，保留本机私有运行配置；未在IDEA中手动点击Run/Debug。

在主项目根目录执行Start-Gbos.ps1，可复用/启动数据库、Java8084与网页5175。
prepare-idea-backend.ps1已改用deploy/local，IDEA运行前可用它释放网站代启的8084。

## 已清理和归纳

- 删除确认的24个旧目录/工作区，以及88项补充临时文件/旧配置/旧产物。
- 旧源码独有修改已保存为私有retired-sources.zip并验证CRC；Git全部引用保存为history.bundle并验证。
- 旧脚本、配置、审计结果及补丁保存为temporary-files.zip；不重复保存已替代的JAR、源视频、构建缓存。
- 旧Git worktree已正确解除登记，保留主Git仓库及其分支/提交。当前只有主工作区。
- 处理目录前校验P1内绝对路径；发现1个依赖目录链接，只解除链接本身，没有删除链接目标。
- 规划原文件移入docs/source-materials，保留原ZIP与展开文档；最新部署包和v2/精简动画继续保留。
- Docker配置统一到deploy/local与deploy/production。网页Docker入口脚本放在web/scripts/production-entry.mjs，修正COPY上下文。
- P1文件占用由约11.59GiB降至约3.81GiB，包含保留的恢复包和最新完整镜像包；不同盘统计口径可能略有差异。

## Docker

- 当前本地G-BOS项目名gbos，容器gbos-mysql与gbos-redis，卷gbos_mysql_data与gbos_redis_data。
- 端口仍为回环23308、26381；数据库gbos2_task043，Redis逻辑库1；密码未变，私有文件归入.local/runtime/gbos。
- 当前和旧开发MySQL先导出SQL压缩备份并验证；当前数据库停止后完整复制卷，保留账号、车辆、终端和绑定。
- 删除14个旧G-BOS容器、16个旧卷、5个旧网络及5个旧镜像标签。
- 回收7.814GB无用构建缓存。没有执行全局volume/system prune，保留非G-BOS镜像和服务。
- Docker当前共12个容器、8个数据卷；其中只有2个当前G-BOS容器。CAN/VCU、n8n、can-cloud、vehicle-iot-dev未改动；fault-chart整理前已unhealthy，本次保持原状。

## 验证

- 主项目新位置通过build.ps1：60项后端测试通过，0失败/错误/跳过。
- 新数据库读取确认sys_user为13行，车辆/终端/绑定各100行；不把13行等同于13个活动账号。
- 迁移及全部清理后，两次通过55组同源/Java原生查询，当前账号列表与习惯读取成功。
- 官网、登录、工作台、大屏4个页面均200，引用的14个本地静态资源全部成功。
- 完整校验100辆车、6区域、36天、360万条基础样本、3600份日报、4824充电会话，车辆ID/坐标/时间/快照对应一致。
- Start-Gbos.ps1实际运行通过，当前网页5175和后端8084继续运行，MySQL/Redis均healthy。
- Docker入口脚本通过Node语法检查，COPY源文件在web构建上下文中；本次未重建前端Linux镜像，最新包保留此前已验证的运行镜像，仅同步部署配置/说明。
- 没有执行工作库V017或其他SQL迁移，没有提交推送或改发布版本。

## 恢复与记录

恢复包位于主项目.local/backups/cleanup-2026-11-09，不入Git；含私有配置，不应公开或随源码上传。
两份逐项确认清单见cleanup-2026-11-09-pending.md与cleanup-2026-11-09-supplement.md，均已执行。
业务验证证据位于web/verification/cleanup055-*和simulation-integrity.json，操作清单与数据库备份在恢复包内。
历史任务中的旧路径属于当时记录，以本记录和根README的当前路径为准。
