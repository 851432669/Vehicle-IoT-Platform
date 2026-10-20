# 当前开发任务

## TASK-005：基础平台本地运行与登录隔离验证
- 创建日期：2026-10-13
- 最后更新：2026-10-13
- 状态：已完成
- 关联需求：REQ-001、REQ-015；首期范围见 ADR-005。
- 前置任务：[TASK-004](TASK-004.md) 已完成；全局 JDK 21、后端编译和前端生产构建已通过。

## 目标
在独立开发环境运行已初始化的 RuoYi 底座，验证租户登录、权限、登出和 A/B 企业数据隔离，为车辆管理与数据导入提供可靠基础。

## 范围与约束
- 准备本地数据库、Redis 与运行配置，不修改用户已有业务数据库。
- 核对初始化脚本，明确本地种子账号策略；真实密码和密钥只放忽略文件或进程环境，不入库或聊天。
- 保持租户和接口加密机制，不为启动便利跳过鉴权。
- 不发布站点、不推送 Git；不提前实现缺少确认契约的车辆/导入模型。

## 实施步骤
1. 核对上游数据库脚本与必要服务，选择独立开发数据库/容器方案。
2. 配置数据库/Redis/JWT/接口密钥，按最小运行依赖处理未使用的辅助服务。
3. 启动后端和前端，记录实际端口与运行命令。
4. 使用两租户账号验证登录、权限及跨租户访问拒绝，清理本地测试数据。
5. 同步进度、API/运行说明和验证结果。

## 验收条件
- [x] 后端/前端分别监听 127.0.0.1:8080/5173，MySQL/Redis 健康且连接通过。
- [x] 经前端代理的加密登录、验证码、角色权限、登出与 Token 失效检查通过。
- [x] A/B 同用户名、列表、详情、客户端租户伪造及同名参数缓存隔离通过。
- [x] 随机密钥仅在忽略文件；1180 个可审阅文件和运行日志未含本次生成的私有值。
- [x] 本地运行、架构/API/来源、进度与完整任务记录同步。

## 当下业务输入
车辆字段、导入文件样本、格式/单位、重复/失败处理、租户生命周期和角色细则尚待确认。首期已选择基础平台，RuoYi 底座已确定，后续曲线/告警/报表和 AI 不纳入此运行验证任务。

## 验证结果
本任务已完成明确范围的本地运行与基础权限隔离验收。最新结果：独立 MySQL 8.4.11/Redis 7.4.11、36 表、前后端运行，31 项实时 API 检查全部通过；之前已完成 36 模块 clean install、实际 IDEA 导入及19项配置/n8n离线测试。浏览器端到端、IDEA Debug、车辆/文件及全产品隔离未验证；不能把基础用户范围扩大为完整 SaaS 交付。

2026-10-13 根据用户的安装/IDEA/联调问题进行只读准备核对：MySQL80 服务运行中，Docker 容器清单未发现 Redis；确认 dev 默认开启监控/SnailJob，可在运行参数中关闭客户端。已完善开发入口，记录父 POM 导入、JDK、启动类、必要配置和 Vite 代理；未安装 Redis、创建数据库或启动平台，任务保持待开始。

2026-10-13 用户随后报告 IDEA 命令行过长：定位到原快照导入路径和 Java 27 语言级别，备份后修正本地 .idea/misc.xml，新增不含凭据的 .run/DromaraApplication-Local.run.xml，使用 ARGS_FILE/JDK 21。XML 检查及 115692 字符 classpath 的 Java 参数文件版本检查通过，未运行 Spring Boot 或改业务代码；实际 IDEA 重载/启动仍未验证。MySQL80 服务仍运行中，但项目库尚未初始化；Redis 未准备，Nginx 非本地 Vite 联调前提。

下一步：在 IDEA 重载正确父 POM 并选择新配置；准备独立项目数据库、Redis 和本地密钥后验证平台登录。全部验收项完成前不归档。

2026-10-13 随后处理 ruoyi-common-bom:5.6.2 远程查找失败：核对源码模块及本机缓存，缓存原本仅有 .lastUpdated，没有 BOM POM。执行独立 BOM install，再从 Web/backend 执行 -pl ruoyi-admin -am -DskipTests install，BOM 及 32 个所需 reactor 模块安装成功；单模块 -o -f ruoyi-admin/pom.xml -DskipTests validate 成功。只写本机 Maven 制品缓存及忽略的构建产物，未更改 POM/业务源码、仓库镜像或依赖版本；本次测试跳过，IDEA 重载/平台启动/数据库/Redis 联调仍未验证。

2026-10-13 随后处理 env.VIO_MONITOR_PASSWORD 提示与上游外部配置清理：该 Maven 引用由初始化替换示例密码引入，已从三个构建 profile 删除；监控凭据只在运行时读取，客户端默认关闭，短信/第三方登录示例通道清空，任务 token/邮件值改为运行时配置，注释示例密钥已移除。增加 SocialProperties 空 Map 初始化与三项配置回归测试，导入流程接入 sanitize-upstream-config.ps1。

验证：19 项配置/n8n 离线测试全部通过；完整工程 -DskipTests install 的 36 个 reactor 模块全部成功，旧父 POM 缓存已覆盖；10 个源 YAML 脱敏配置扫描（公开 OpenAPI 联系元数据除外）、清理幂等性及 POM 引用核对通过。Maven install 阶段跳过测试，测试在独立 test 命令执行。未启动平台、注册监控、执行任务、调用短信/邮件/第三方登录或用户旧 n8n。IDEA 实际同步、数据库/Redis/密钥及登录隔离仍未验证，本任务继续进行中。

## 交接文档
2026-10-13 用户再次提供同步/JVM 5 截图，idea.log 确认增量同步插件解析被取消，旧模块模型 LANGUAGE_LEVEL 为 JDK_1_5。用户确认退出 IDEA 后，执行 repair-idea-maven.ps1：备份 .idea，显式配置项目/36 模块目标 21，修复原 DromaraApplication 的 ARGS_FILE/JDK，并将本项目旧外部模型、Maven/编译缓存移入 .local 可恢复备份。POM 明确 release/source/target，.mvn/maven.config 固定既有 revision=5.6.2，导入流程同步。

完整 clean install 的 36 个 reactor 模块全部 SUCCESS（36 次 clean、35 次 flatten clean）；DromaraApplication.class major=65（Java 21），本次跳过测试。已恢复 IDEA 并实际完成全量导入：插件 unresolved=[]，36 个模块 LANGUAGE_LEVEL/外部字节码目标均为 Java 21，项目目标也为 21。IDE 内 Build/Run 尚未再次执行，数据库/Redis/登录隔离验收未执行，TASK-005 保持进行中。日志可选 sources 附件下载失败仍存在，不把它描述为平台二进制构建失败。

[开发入口](../../docs/development.md)、[环境记录](../../docs/environment.md)、[进度](../../docs/progress.md)、[需求](../../docs/requirements.md)。

## 最终本地运行交付（2026-10-13）
- 独立环境：vehicle-iot-dev Compose，MySQL 13306、Redis 16379，固定摘要、独立卷；旧 MySQL/业务卷未改。36 表，初始用户/租户各1，外部 OSS 0。
- 服务：后端8080、前端5173均保持运行；真实验证码/接口加密/JWT/租户/权限开启。监控/调度/短信/第三方登录及 n8n 执行关闭；旧n8n最新观察已停止，本次未恢复或触发它。
- 验证：运行脚本 verify-local-platform.py，经 Vite /dev-api 完成31项实时检查；匿名、明文登录、写权限、跨租户密码/列表/详情、tenantId伪造、缓存与登出失效均按预期。验证码从自己的开发Redis取值但后端校验开启。临时企业/用户/角色/部门/参数/日志与缓存已清理。
- 凭据：随机用户密码符合5..30字符，BCrypt存储；JWT/RSA/数据库/Redis私有值只在忽略文件和进程环境。登录信息在 .local/platform/login.txt，不在聊天/提交中输出。
- 改动文件：Web/backend/dev/compose.yml、dev/sql/001-platform.sql/002-workflow.sql；scripts/prepare-local-platform.py、verify-local-platform.py、start-local-platform.ps1、stop-local-platform.ps1、requirements-local-dev.txt；.gitignore；本地私有IDE/env/配置；README、架构、API、需求、环境、开发/本地运行、ADR-008、来源/进度/任务及归档。
- 最终审计：31项实时检查通过，前端HTTP入口200且正确 main.ts；归档后1181个可审阅文件及运行日志私有值扫描通过，依赖健康。新Python脚本编译、PowerShell语法及30文档/110相对链接/16需求/8决策核对通过。
- 未验证：浏览器交互（browser/node工具沙箱初始化失败）、IDEA Debug交互、车辆/文件/后台业务/AI隔离与生产部署。19项历史测试不是本次实时31项；clean install阶段明确跳过测试。
- 运行交接：[本地平台](../../docs/local-platform.md)，包括安全停止当前托管实例及 IDEA **Vehicle IoT - Dev** 配置。下一步确认车辆契约，再分配业务任务；当前任务归档后设为待分配。
- Git：未暂存、提交、推送或远程发布。

## Web 结构交接（2026-10-13）
[TASK-006](TASK-006.md) 已完成目录迁移与分层验证。运行位置为 Web/backend 与 Web/frontend，后端仍采用 RuoYi MVC/业务/持久化分层；前端五层说明见 [Web 分层架构](../../docs/web-architecture.md)。两端在新路径编译/构建通过，当前 TASK-005 的运行和登录验收仍未执行。


## n8n 临时接入交接（2026-10-13）
[TASK-007](TASK-007.md) 已完成旧链适配与原四服务恢复，17 项专项测试（含实际健康）通过。接入与执行默认关闭；本任务准备登录/Redis 后，再配置实际绑定租户并验证接入状态与批次归属，正式分析/模型/邮件需明确样本和外部效果。当前开始处理启动准备，尚未完成运行验收。详见 [接入说明](../../docs/integrations/n8n.md)。
