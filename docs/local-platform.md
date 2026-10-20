# 本地基础平台运行

最后更新：2026-10-14

## 已验证的运行状态
当前37项真实API检查经Vite代理通过，含登录/权限/中文/双租户与动态路由清理。TASK-010移除上游宣传/官网入口，停用未接入的监控/调度后台菜单；前端http://127.0.0.1:5173，后端127.0.0.1:8080。历史任务记录保留其当时验证范围。

## 上游跳转清理（2026-10-14）
首页已改为Vehicle IoT工作台，顶部源码/文档图标及通知Gitee链接移除；独立库的PLUS官网菜单精确删除，Admin监控/任务调度菜单禁用。数据备份在.local/platform/upstream-links-backup-20261014-083826.sql，包含私有数据，禁止上传。

初始化004-disable-upstream-links.sql与准备脚本同步；前端监控/调度配置示例留空，本机已知示例地址清空，任意用户自定义URL不覆盖。后台页面无配置时不创建iframe。许可证/来源、租户/用户/角色等本地管理和可选后台源码保留；将来接入自有后台需显式配置地址并启用对应菜单。

已打开浏览器中的旧菜单保存在当前会话里，请退出登录后重新登录并刷新，关闭旧官网/监控页签；此次不要求重启Java后端。更新已由Vite热加载，本机.env变化后开发服务器已自动重启。

验证码没有关闭：测试工具从自身独立开发 Redis 读取一次性挑战值，后端仍执行验证码校验。浏览器 DOM/页面交互未验证，computer-use 的浏览器及 Node 工具因沙箱初始化失败无法启动；不把 API 检查称为浏览器端到端验收。

## 服务与版本
| 服务 | 本机地址 | 本次实际版本/用途 |
| --- | --- | --- |
| Vue/Vite | http://127.0.0.1:5173 | Vite 7.3.2，前端代理 /dev-api → 后端 |
| Spring Boot | http://127.0.0.1:8080 | Java 21 / Spring Boot 3.5.15，租户/验证码/鉴权/接口加密开启 |
| MySQL | 127.0.0.1:13306 | 8.4.11，独立库 vehicle_iot_dev，应用账号 vio_app |
| Redis | 127.0.0.1:16379 | 7.4.11，启用密码，独立数据卷 |

Compose 项目 vehicle-iot-dev；容器 vio-dev-mysql / vio-dev-redis；独立卷 vehicle-iot-dev_mysql_data / vehicle-iot-dev_redis_data。镜像摘要固定在 [compose.yml](../Web/backend/dev/compose.yml)，这是本地验证环境，不代表生产版本/部署策略已确定。没有复用或修改旧业务库、旧工作流卷或 Windows MySQL80 数据。

## 登录与私有配置
登录使用平台租户 000000、账号 admin。随机密码见本机 .local/platform/login.txt；不复制到 Git 或聊天。其他本机私有配置：
- .local/platform/secrets.json：随机数据库/Redis/JWT/接口密钥与开发密码。
- .local/platform/backend.env：后端运行环境变量，Spring 不自动读取；启动脚本负责注入。
- Web/frontend/.env.development：配套本地接口密钥与新客户端 ID，Vite 自动读取。
- .idea/runConfigurations/Vehicle_IoT_Dev.xml：仅本机的 IDEA 运行配置，包含环境变量，已被忽略。

初始用户只有 admin；上游默认用户密码、第三方客户端凭据和 OSS 配置没有导入。源码种子保留菜单/字典/表结构，管理员 BCrypt 密码和初始账号密码在本地生成。未配置对象存储，所以文件上传/下载尚未验证。监控/SnailJob、短信、第三方登录和 n8n 执行保持关闭；没有运行 AI/模型或发送邮件。

## IDEA 启动与断点
IDEA 打开仓库，Maven 关联 Web/backend/pom.xml，项目及模块 SDK 使用 ms-21。本机选择 **Vehicle IoT - Dev**（标准 Java Application），包含本地环境变量、ARGS_FILE、dev profile、128..768 MB 应用堆和文件/控制台 UTF-8。监控/SnailJob 服务暂不需启动，旧入口已备份，源码保留。

IDEA运行前，在仓库根目录执行准备命令，启动并等待独立MySQL/Redis健康、核对主机MySQL握手、停止匹配记录的托管后端，并确认8080空闲：
```powershell
& scripts/prepare-idea-run.ps1
```
看到IDEA_READY后，选择Vehicle IoT - Dev，再Run/Debug。前端保持运行、Docker保持开启；Running并不一定代表数据库就绪。脚本默认等待180秒，失败报错，未知8080实例不会自动停止。TASK-009已直接在用户IDEA启动的实例上完成36项真实API检查；断点和GUI自动化仍未验证。已在IDEA运行时不要启动第二个实例，完整重启先按IDEA Stop，再准备/Run；不必每次clean。

TASK-009核对用户日志：17:10:47启动IDEA时MySQL也开始重启，17:11:05才ready；Communications link failure/EOF是根因，Bean依赖异常和关闭上下文的Undertow异常是连带结果。每次Docker/依赖重启后先运行准备命令，等待健康后再启动Java，不需为此修改Bean或更换Maven版本。

TASK-008 已排除 .local/上游副本/Python 环境、node_modules 等目录索引，IDE 自身堆未提高。重新生成本机索引排除与唯一运行入口时，先关闭 IDEA，在根目录执行：
```powershell
& .local/platform-venv/Scripts/python.exe -X utf8 scripts/configure-idea-local.py
```
脚本先备份 .idea，保留有效 Maven 缓存和源码；运行配置内真实秘密保持忽略。备份在 .local/idea-usability-*。

## 命令行启动/停止
在仓库根目录执行：
```powershell
& scripts/start-local-platform.ps1 dependencies
# 在两个独立终端分别启动，停止时使用各自终端 Ctrl+C。
& scripts/start-local-platform.ps1 backend
& scripts/start-local-platform.ps1 frontend
```
这些脚本启动的是同一套本地数据，不生成新密码或重复初始化已存在的卷。不要在已经运行相同实例时再次启动。

本次由助手启动的 Java/Node PID 与创建时间保存在 .local/platform/processes.json；stop-local-platform.ps1 仅停止该已记录实例，核对 PID/创建时间，拒绝停止被复用的其他进程。手动或 IDEA 启动的实例用相应终端/IDE 停止。需要同时停止独立数据库和 Redis：
```powershell
& scripts/stop-local-platform.ps1 -Dependencies
```
它只 stop，不删除数据卷。数据保留在独立 Docker 卷中，重开 Docker 后使用 dependencies 启动。

## 重建本地环境与验证
```powershell
python -m venv .local/platform-venv
& .local/platform-venv/Scripts/python.exe -m pip install -r scripts/requirements-local-dev.txt
& .local/platform-venv/Scripts/python.exe -X utf8 scripts/prepare-local-platform.py
```
准备脚本只在无本地 secrets.json 时生成新凭据，拒绝覆盖已填写的前端密钥；密码遵守现有登录的 5..30 字符限制。数据库只在空数据卷第一次启动时执行初始化。已存在的配置保留，不通过删卷或覆盖秘密来修复运行问题。

启动依赖、后端和前端后，运行：
```powershell
& .local/platform-venv/Scripts/python.exe -X utf8 scripts/verify-local-platform.py
```
脚本会创建保留编号 100001/100002 的临时企业以及只读用户，在已有同编号数据时拒绝覆盖；验证后删除测试用户/角色/部门/参数/租户及缓存，报告只含检查名称和结果，不包含密码/Token。仅用于本机独立开发环境，不面向生产执行。

当前37项全部通过，sys_user/sys_tenant各1条，测试数据为零。数据库36表、OSS配置0条，私有报告/日志在.local/platform。历史31项遗漏中文，TASK-008补5项，TASK-010再增动态路由清理检查；各历史任务保留当时结果。

## 中文乱码修复与浏览器刷新
旧初始化时，客户端按 Latin-1 解读 UTF-8，虽库为 utf8mb4，数据仍成为乱码。已备份到 .local/platform/encoding-backup-20261013-164101.sql，事务按原值匹配修复292处可逆文本，保留正常中文/凭据/用户数据；缓存只失效数据库派生项，未清空认证会话。所有初始化文件现有 SET NAMES utf8mb4，未来首次导入不再依赖客户端默认编码。

打开的浏览器页面可能保留旧菜单标题，请退出登录后重新登录并刷新；旧页签仍有乱码时关闭旧页签。不是通过修改字体或在前端猜测字符编码修复。脚本 scripts/repair-local-encoding.py 默认只读扫描，--apply 会先备份再事务修复，仅作用于独立本地 vehicle_iot_dev。

## 尚未验证及下一步
车辆业务、文件/OSS、实时监控、导出、后台任务和AI隔离未验证；36项证明基础API及中文返回范围。TASK-009已确认用户实际IDEA Run进程/接口正常，浏览器/IDEA Debug交互仍未验证。IDE模型加载/索引结束，但内存和自身组件问题不能承诺全部解决。后续先明确车辆/样本/错误契约。
