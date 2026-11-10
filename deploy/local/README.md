# G-BOS 本地环境

当前 G-BOS 只有一套本地数据库容器，Compose 项目名为 gbos。

|容器|用途|本机端口|数据卷|
|---|---|---|---|
|gbos-mysql|账号、车辆和业务数据|127.0.0.1:23308|gbos_mysql_data|
|gbos-redis|会话、缓存与锁|127.0.0.1:26381|gbos_redis_data|

Java 在本机8084运行，统一网页在5175运行，便于IDEA调试；生产容器方案在../production。
所有依赖私有配置位于项目根.local/runtime/gbos，不提交Git。

在项目根目录启动：

~~~powershell
.\Start-Gbos.ps1
~~~

只启动数据库：

~~~powershell
docker compose -f deploy/local/compose.yml up -d --wait
~~~

在IDEA启动Java前，先运行web/scripts/prepare-idea-backend.ps1，释放网站代启的8084，再运行GbosApplication。
停止本组数据库使用docker compose -f deploy/local/compose.yml stop。不要使用down -v，会删除当前业务数据。
MySQL为gbos2_task043，账号gbos2_app；密码从本机私有文件读取。Redis逻辑库2。

本次整理保留CAN/VCU、n8n、can-cloud和vehicle-iot-dev；它们使用各自项目组和数据，未改动。
fault-chart在整理前已为unhealthy，本次未修改其实现和运行状态。
