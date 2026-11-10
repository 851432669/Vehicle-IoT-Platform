# 硅谷 Ubuntu 24.04 / 2核4GB 部署候选

2026-11-09新增：[当前CI/CD及首次上线步骤](CI-CD.md)。自动发布使用版本目录、镜像digest及shared配置；
以下是旧的手动镜像导出候选流程，不要与新目录布局混用。云端尚未完成应用上线，实际状态见上述文档。

当前配置包含 Nginx、统一网站、Java 21、MySQL 8.4 和 Redis 7.4。
默认只在服务器本机开放8088。正式公网入口需要配置域名和真实HTTPS证书。
本目录不包含开发机账号、密码、数据库快照或证书。

## 1. 在开发机构建并导出镜像

Docker Desktop 使用 Linux 容器模式。后端构建需要 JDK21。
实际后端源码位于 P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend。

~~~powershell
mvn -f "E:/Projects/IDEA_Projects/P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend/pom.xml" package -Dgroups=dev -Dmaven.test.skip=false -DskipTests=false
docker build -t gbos-backend:candidate "E:/Projects/IDEA_Projects/P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend"

# 在 web 目录构建三套统一网站
docker build -t gbos-web:candidate .
docker pull nginx:stable-alpine
docker pull mysql:8.4
docker pull redis:7.4-alpine
docker save -o gbos-images.tar gbos-backend:candidate gbos-web:candidate nginx:stable-alpine mysql:8.4 redis:7.4-alpine
~~~

各命令成功后再执行下一步。发布时记录镜像ID，使用本轮已经验收的镜像。
将镜像tar及本production目录上传到服务器。不上传开发机的.env.local或.local。

## 2. 初始化云端配置

服务器安装Docker和Compose v2，将本目录放在/opt/gbos。
下列操作只适用于首次新部署。

~~~bash
cd /opt/gbos
sudo docker load -i /path/to/gbos-images.tar
cp .env.example .env
mkdir -p private
cp backend.env.example private/backend.env
cp web.env.example private/web.env

sudo docker run --rm --user "$(id -u):$(id -g)"   -v "$PWD:/deploy" --entrypoint node   gbos-web:candidate /deploy/init-secrets.mjs /deploy
chmod 700 secrets private
chmod 600 .env private/*.env
~~~

在.env设置GBOS2_WEB_IMAGE=gbos-web:candidate和GBOS2_BACKEND_IMAGE=gbos-backend:candidate。
在private/web.env填写导入数据库sys_client中本站WEB客户端的GBOS2_CLIENT_ID。

init-secrets.mjs独立生成数据库、Redis和配套登录密钥，已有目录会拒绝覆盖。
Compose文件型secret是绑定挂载。secrets目录保持0700，文件0444，允许容器的非root用户读取。
密钥目录应另行加密备份。更换密钥需要评估会话失效及数据解密兼容性，不能重新初始化覆盖。

## 3. 恢复数据

~~~bash
sudo docker compose up -d --wait mysql redis
~~~

先导出开发机gbos-mysql内的gbos2_task043数据库，再传到backups。
导入前核对目标是新环境。已有数据的环境要先备份并暂停写入。

~~~bash
mysql_container=$(sudo docker compose ps -q mysql)
sudo docker cp backups/gbos2.sql "$mysql_container:/tmp/gbos2.sql"
sudo docker compose exec -T mysql sh -c   'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot < /tmp/gbos2.sql'
~~~

数据库名要与.env的GBOS2_DATABASE一致。MySQL初始化配置只在空卷生效，
修改secret不会自动修改已有数据库密码。恢复后核对gbos_app对目标库的读写权限。

新安装需按后端dev/sql和src/main/resources/db/migration说明初始化平台和业务表。
已有库不要重复执行早期建表脚本。新增V017__active_account_name.sql在执行前，
按脚本检查活动重名账号，备份后人工应用。应用启动不会自动执行迁移。

网站头像、模拟数据也要迁移。开发机web/.local/avatars和simulation-v1分别放到
web_data卷的avatars和simulation下，确保node用户可读写。
GBOS2_SIMULATION_ENABLED默认false，模拟目录恢复完成且仍需演示时才开启。
原生媒体当前存储于MySQL内容表，随数据库恢复。

## 4. 本机端口预演

~~~bash
sudo docker compose up -d --wait
sudo docker compose ps
curl -I http://127.0.0.1:8088/login
~~~

MySQL、Redis、Java及网站均未直接发布公网端口。
backend健康检查只验证应用端口已启动，web检查登录页面响应。
还需实际验收登录、管理员/非管理员、跨租户拒绝、查询、账号写入及文件读取。

## 5. HTTPS正式入口

域名A记录解析到服务器公网IP。将https.conf中的server_name设为实际域名。
把CA证书fullchain.pem和私钥privkey.pem放进tls目录。
acme目录供HTTP-01使用，证书申请和续期由运维完成，续期后执行nginx reload。
.env设置GBOS2_HTTP_BIND=0.0.0.0:80、GBOS2_HTTPS_BIND=0.0.0.0:443。

~~~bash
sudo docker compose -f compose.yml -f compose.https.yml up -d --wait
~~~

之后的更新和停止继续使用相同的两个-f参数。
腾讯云防火墙开放80/443，SSH22限制管理来源。
Nginx按来源IP限流，登录类2次/秒、burst6，其他API20次/秒、burst40。
共享出口用户较多时按实测调整，429返回JSON。
API使用no-store，静态资源沿用内容指纹长期缓存，入口HTML重新校验。

## 6. 初始资源、并发和容量边界

- Java容器1280MB，堆256–640MB、Direct128MB、Metaspace192MB，G1及GC日志。
- MySQL容器896MB，Buffer Pool512MB、连接50、锁等待5秒、慢查询阈值1秒。
- 网站512MB，Node24，V8 old-space320MB。
- Redis192MB，maxmemory96MB、noeviction、AOF everysec。
- Nginx64MB、2个worker。操作系统、页缓存和Docker仍需预留内存。
- Java连接池2–10，Redisson线程4/Netty4、连接2–12。
- 业务异步复用Spring Boot执行器，核心2/最大4/排队64，超载拒绝，关闭时有限等待。

以上为起始预算，需要按云端RSS、GC、连接等待、慢SQL、429和磁盘增长调整。
Redis承载会话及锁，noeviction避免驱逐这些状态，内存达到上限要告警并治理。
数据库指令outbox继续用于可靠排队。本轮未接入独立MQ和熔断平台。

账号资料、角色/岗位关联和删除先锁定同租户账号行，批量按ID排序加锁。
单行密码/状态更新有数据库自身行锁。两个管理员先后提交旧表单仍采用最后提交结果，
尚未新增跨请求版本号。V017为新建和改名提供数据库唯一约束，应用前不能视为已生效。
账号变更后的会话撤销失败重试仍需专门验收。

## 7. 备份与回滚

容器标准输出轮转每份10MB、保留3份。Java落盘日志及MySQL慢日志按实际增长管理。
数据库每日备份到本机之外，另备份文件卷和密钥，定期在空库演练恢复。
60GB磁盘不能无限保留逐秒数据，需要明确保留周期并监控binlog、日志和镜像占用。

应用回滚切换到上一版GBOS2_*_IMAGE后重建容器。
数据库变更需事先验证向前兼容性，不能把SQL倒序执行当作回滚。
docker compose down不要附加-v，否则会删除数据库及文件卷。


2026-11-09：Java 后端已整理为单个 Maven 工程，入口 com.wisdommotor.gbos.GbosApplication，产物 target/gbos-backend.jar。
构建上下文为 backend 根目录；旧的 gbos-admin 命令和 052 镜像仅作迁移前记录。升级包名后需使用空的独立 Redis 逻辑库，
例如在 private/backend.env 设置 GBOS2_REDIS_DATABASE=2。保留旧逻辑库用于回滚，重新登录；不要直接清空会话/锁所在库。

