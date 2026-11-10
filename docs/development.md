# 基础平台开发入口

最后更新：2026-10-24

TASK-031：已增加前端-Lan启动选项，支持同网络笔记本通过宿主IP访问5173/5174；后端和Docker依赖继续走回环代理。当前地址、命令及排障见[局域网访问](lan-access.md)。

TASK-028：[5173登录主页](http://127.0.0.1:5173/index)为模拟流量座舱，[地球星环](http://127.0.0.1:5173/traffic/globe)为子页；原真实累计指标管理移至/metrics。无需新增数据库/采集服务，新增性能/地区/历史/P95全为模拟。可直接预览[流量版](http://127.0.0.1:5173/agent-cockpit/index.html?view=flow)或[地球版](http://127.0.0.1:5173/agent-cockpit/index.html?view=globe)，原版参考为/agent-cockpit/original.html。Web/frontend执行npm ci后npm run dev即可自动构建展示产物；生产使用npm run build:prod。详见[数据与权限边界](traffic-operations.md)。

TASK-023：[5174首页](http://127.0.0.1:5174/)已有产品图文菜单/精选轮播/搜索入口，[车型目录](http://127.0.0.1:5174/vehicles)及/vehicles/electric-bus等六个系列详情无需登录。图片为官网来源本地WebP，不需配置新服务或业务API。内部工作台仍独立认证，按路由加载；[公开目录与路由说明](../Web/G-BOS/api/contracts/public-website.md)。

TASK-019公开入口：[5173 SaaS介绍](http://127.0.0.1:5173/)和[5174企业介绍](http://127.0.0.1:5174/)均无需登录，按钮进入各自/login；认证后总台/index、G-BOS/workspace/monitor。两站企业简洁/柔和界面已正式应用，5175画廊保留。[界面位置、内容来源和验证范围](ui-rollout.md)。无需增加数据库/中间件或修改后端端口来使用这些界面。

## G-BOS独立业务站入口（ADR-011）
新增工程位于Web/G-BOS/backend与frontend，后端8081、前端5174，独立MySQL23306和Redis26379。IDEA单独打开Web/G-BOS/backend/pom.xml并选JDK21；模块gbos-admin，主类org.dromara.GbosApplication，验证码与登录密钥不与旧工程共用。先准备配置/构建/等待依赖健康，详细命令与私有登录信息位置见 [G-BOS运行说明](../Web/G-BOS/README.md)。下文原有8080/5173工程的命令继续保留，只适用于Web/backend/frontend，不能用它们启动新站或共用.env。

## 已初始化的工程
- Web/backend/：固定 RuoYi-Vue-Plus v5.6.2，Spring Boot 3.5.15，Java 21，Maven 多模块；入口为 ruoyi-admin 的 org.dromara.DromaraApplication。
- Web/frontend/：匹配 plus-ui v5.6.2-v2.6.2，Vue 3、TypeScript、Vite、Element Plus；使用 npm 与 package-lock.json。
- 来源提交及许可证见 [上游来源](../THIRD_PARTY_NOTICES.md)。三个客户端空目录保留，Web 现在承载网页工程。

以上是框架初始化，不代表已完成登录、车辆或数据导入的业务验收。

后端规则与 MVC 职责见 [Web 分层架构](web-architecture.md)；前端已按 app、presentation、application、infrastructure、shared 物理分层。修改两端先读取各自 AGENTS.md。index.html 启动入口是 src/app/main.ts。

## IDEA 导入
重启 IDEA 以继承新的 JAVA_HOME/PATH。打开 Web/backend/pom.xml，Project SDK 和 Maven 导入/运行 JDK 均选择 D:\jdks\ms-21.0.12.1。IDEA 自身 JBR 与项目 SDK 是不同设置。

当前已创建独立开发数据库/Redis并生成随机运行配置；版本、登录和启动步骤见 [本地运行](local-platform.md)。源码凭据仍为环境变量占位符，不应使用上游默认示例账号或密钥部署。

具体操作：
1. File → Open，选择 D:\Work\Vehicle-IoT-Platform\Web\backend\pom.xml，作为项目打开；导入的是多模块父工程。
2. File → Project Structure → Project，将 SDK 设为 JDK 21；Settings → Build, Execution, Deployment → Build Tools → Maven 中选 Bundled Maven，Importing 的 JDK for importer 和 Runner 的 JRE 均选项目 JDK 21。
3. Maven 面板勾选 dev profile 并 Reload All Maven Projects。资源包含 @profiles.active@ 等过滤标记，应正常执行 Maven 资源处理，不直接把原始 YAML 当作独立运行配置。
4. 在仓库根目录先执行 scripts/prepare-idea-run.ps1，看到IDEA_READY后选 **Vehicle IoT - Dev**（Java Application）Run/Debug；Main class 为 org.dromara.DromaraApplication，classpath 为 ruoyi-admin，JDK21，含私有开发凭据。准备命令等待数据库/Redis真正健康并释放匹配的托管8080，见 [本地运行](local-platform.md)。
5. 在该运行配置中填写本地环境变量，并设置下文程序参数。数据库/Redis/密钥准备完成后才能实际启动并登录；当前未验证 IDEA 内的启动。

导入与 JDK 设置参考 [JetBrains Maven 文档](https://www.jetbrains.com/help/idea/maven-support.html)、[Importing](https://www.jetbrains.com/help/idea/maven-importing.html)、[Runner](https://www.jetbrains.com/help/idea/maven-runner.html)。

## Windows 命令行过长与当前 IDEA 修复
2026-10-13 用户首次从 IDEA 运行时报告“命令行过长”。观察到当前根项目 .idea/misc.xml 导入的是 .local/upstream-backend/pom.xml 原始快照，语言级别为 JDK_27；运行配置模块是 ruoyi-admin，未设置缩短命令行。

首次修复备份在忽略的 .local/idea-backup-*，Maven 路径修正为 Web/backend/pom.xml，语言级别为 JDK_21。早期 DromaraApplication - Local 没有配套本地凭据，TASK-008 已将它及重复入口备份到 .local/idea-usability-*，当前使用私有 **Vehicle IoT - Dev**。维护说明见 [.run/README](../.run/README.md)。

通常不必反复 Reload 或 clean。若 Maven 面板仍关联 .local/upstream-backend，取消关联该旧父 POM，再加入 Web/backend/pom.xml。当前私有运行配置使用标准 Application 和完整本地环境变量；若另开 Web/backend 为独立项目，手动设置：
1. Run → Edit Configurations，选择正确的 ruoyi-admin 启动配置。
2. Modify options → Shorten command line，选择 @argFiles (Java 9+)。
3. JRE 选择 JDK 21，Apply 后运行。该选项不是填写到 Program arguments 里的字符串。

[JetBrains Application 文档](https://www.jetbrains.com/help/idea/run-debug-configuration-java-application.html)说明参数文件可缩短命令行。早期 115692 字符 classpath 只做了 JVM 版本检查；TASK-008 已从 IDEA 实际模型解析 29 个运行模块/318 个类路径项（缺失 0），用私有配置相同的环境和参数实际启动后端，启动耗时 13.505 秒。IDEA 按钮与断点交互仍未验证。

## TASK-008：乱码与索引修复
初始化只设置服务端 utf8mb4，没有设置导入客户端连接编码，导致旧中文被 Latin-1 解读后存入。已备份独立库并按原值匹配事务修复 292 个可逆文本单元格；不重导入覆盖正常数据与凭据。所有初始化 SQL 现有 SET NAMES utf8mb4，真实中文路由、菜单、缓存字典、示例树和管理员昵称检查已加入验证脚本。

IDEA 原始最新编译日志 0 错误/0 警告，耗时约 90 秒；当时系统仅剩约 1 GB 物理内存，日志确认 .local/platform-venv 仍被索引。关闭 IDE 并备份后排除 .local、.git、.idea、logs、out、前端 node_modules/dist/coverage，保留已有 Maven 模型和构建缓存。私有入口 Vehicle IoT - Dev 使用 JDK21/ARGS_FILE/dev、本地凭据、128..768 MB 应用堆和文件/控制台 UTF-8；重复/暂不使用的监控及任务运行项已备份，源码保留。

[官方索引说明](https://www.jetbrains.com/help/idea/project-analysis.html)支持排除无关目录。IDEA 自身的 2 GB 堆未提高，重新打开后模型加载并退出索引模式，但系统仍有内存压力；交互流畅度、Debug 及 IDEA 内部 JCEF/Profiler 问题不能宣称全部解决。普通启动使用增量 Build/Run，避免每次全量 clean。

## IDEA 同步取消与 JVM 5 编译目标（后续修复）
2026-10-13 用户再次提供截图：Maven 同步显示一个泛化错误，IDE 构建提示 JVM 目标 5 与 SDK 21 不兼容。读取 idea.log 确认 14:41 的增量同步在插件解析阶段被取消（Parent job is Cancelling），14:42 的构建按 JVM 5 执行。旧项目外部模型中的模块 LANGUAGE_LEVEL 为 JDK_1_5，编译元数据还混有上游 Java 17/BOM 1.5，不能用此前命令行构建通过代替 IDEA 同步验收。

用户确认关闭 IDEA 后执行 [repair-idea-maven.ps1](../scripts/repair-idea-maven.ps1)：备份 .idea，保留原布局/运行配置及注解处理器，将项目和 36 个 Maven 模块的 IDE 字节码目标显式设为 21，原 DromaraApplication 配置也加上 ARGS_FILE/ms-21；仅将本项目的外部模型、Maven 项目缓存和编译缓存移入可恢复备份，没有清空整个 .m2、IDE 全局索引或其他项目。备份在忽略的 .local/idea-maven-repair-20261013-145207。

父 POM 增加 maven.compiler.release/source/target，均引用既有 java.version=21；独立 BOM 也注明 Java 21。Web/backend/.mvn/maven.config 明确 -Drevision=5.6.2，使 IDE 导入时可见固定 CI-friendly 版本；没有改变底座版本，后续升级需同步版本配置。导入脚本同步这些声明。

已执行完整 Maven -B -ntp -DskipTests clean install：36 个 reactor 模块全部 SUCCESS，日志有 36 次 clean 阶段、35 次 flatten clean，旧 target 和 flatten 构建产物确已清理后重新生成。DromaraApplication.class 的 major version=65（Java 21），配置 XML/脚本语法通过。此次跳过测试，平台启动、数据库/Redis 和登录仍未验证。

修复后已重新打开 IDEA：14:55 发起 incremental=false 的完整导入，14:56 插件解析结束 unresolved=[]，导入完成、收集 36 个模块。最终实际保存的 36 个模块 LANGUAGE_LEVEL 均为 JDK_21，36 个外部编译目标均为 21，项目本地目标也为 21；没有再以旧模型的 JVM 5 状态交接。IDE 内的 Build/Run 尚未再次执行，不能把模型修复当作平台启动成功。

.flattened-pom.xml 是 flatten 插件的生成产物，clean 后 process-resources/install 会重新生成；它已被 Git 忽略，出现在 IDEA 文件树不表示云配置未清理。日志另有个别依赖的 sources 附件下载失败，属于可选源码附件，插件/二进制编译已通过，不作为实际业务运行验证。

## 首期需要的中间件
| 依赖 | 当前用途及准备方式 |
| --- | --- |
| MySQL | 必需，项目现使用独立 Docker MySQL 8.4.11，127.0.0.1:13306，vehicle_iot_dev，应用账号 vio_app；旧 MySQL80 数据未改 |
| Redis | 必需，已准备独立 Docker Redis 7.4.11，127.0.0.1:16379，启用随机密码；验证码、缓存与登录已实际使用 |
| Spring Boot Admin、SnailJob | 当前 dev/prod 已默认关闭客户端；首期登录不必部署这些服务器，显式接入自有实例时再配置与启用 |
| 对象存储 | 文件上传/下载功能使用时再选定并接入；登录阶段仍需数据库里的 OSS 配置表与 Redis 初始化，不必先部署文件服务 |
| n8n | 旧四服务曾恢复，最新检查已停止；临时适配默认关闭，基础登录不依赖它 |
| MQTT、时序库、RAG/Agent 服务 | 后续需求与选型待确认，本阶段无需安装 |

Redisson、MyBatis-Plus、Sa-Token、连接池等是 Maven 管理的 Java 库，不是每个都要单独安装一台服务。导入工程和编译能在 MySQL/Redis 尚未运行时完成，实际启动与登录则需要运行依赖。

首期建议在 IDEA 的 Program arguments 填写（本次没有启动应用）：
```text
--spring.profiles.active=dev --spring.boot.admin.client.enabled=false --snail-job.enabled=false
```
这两个关闭参数只针对监控客户端与任务调度客户端，保留租户、鉴权与接口加密。WarmFlow 是底座内置流程模块，不是另装一台 n8n；默认启用时应核对相应 ry_workflow.sql 表结构。上游 SQL 位于本机忽略的 .local/upstream-backend/script/sql，须先审核，再导入独立开发库，不能直接覆盖旧数据库。

当前 dev 配置使用的核心环境变量：
| 变量 | 用途 |
| --- | --- |
| VIO_MAIN_APPLICATION_DEV_CREDENTIAL_3 | 项目 MySQL 账号密码 |
| VIO_MAIN_APPLICATION_DEV_CREDENTIAL_8 | 项目 Redis 密码 |
| VIO_MAIN_APPLICATION_CREDENTIAL_60 | JWT 密钥 |
| VIO_MAIN_APPLICATION_CREDENTIAL_63 | 后端响应加密公钥，对应前端 VITE_APP_RSA_PRIVATE_KEY |
| VIO_MAIN_APPLICATION_CREDENTIAL_64 | 后端请求解密私钥，对应前端 VITE_APP_RSA_PUBLIC_KEY |

数据库 URL/用户名和 Redis 主机/端口也须按实际实例覆盖。后端 .env 文件不会被 Spring 自动读取，需在 IDEA Environment variables 或运行进程中注入；前端 Vite 会读取本地 .env.development。密钥和密码不要填进可提交的运行配置或文档。

## Maven 监控变量与上游外部配置清理
2026-10-13 用户报告 IDEA 无法解析 env.VIO_MONITOR_PASSWORD。该引用是初始化时替换示例密码引入的本机 Maven 环境变量，不代表上游私有云地址；未设置时会留下无法解析的符号。此前清理没有覆盖全部示例通道与注释密钥，现已补齐。

- 从父 POM 的 local/dev/prod 移除 monitor.username/password 构建属性；所有监控用户名和密码改由 Spring 运行时读取 VIO_MONITOR_USERNAME / VIO_MONITOR_PASSWORD，缺省为空。Maven 同步和构建不再需要监控密码，也不把它烘焙进构建产物。
- 主应用和可选辅助模块的监控客户端默认关闭；主应用 dev/prod 的 SnailJob 默认关闭，示例 token 改为 VIO_SNAIL_JOB_TOKEN。未来接入时须配置自有实例的地址、用户名、令牌并显式启用。监控端点的元数据凭据使用 VIO_ACTUATOR_USERNAME/PASSWORD，和监控中心登录凭据区分。
- 清空 dev/prod 的短信 blends 和第三方登录 type 示例供应商，去除其远程演示 SSO/应用 ID/回调。SocialProperties 的 type 默认空 Map，使未配置供应商返回既有“不支持”处理，不因 null Map 报错；配置自有供应商仍可绑定。
- 邮件继续禁用，示例 SMTP 主机、发件人、用户名和密码改为 VIO_MAIL_HOST/FROM/USER/PASSWORD 的运行时空默认；移除 YAML 注释中旧示例 RSA 密钥。JWT、租户、验证码和接口加密保持原有安全要求。
- 保留 Maven 公共依赖镜像、公开文档、OpenAPI 联系元数据、上游来源和许可证；它们不是默认连接的业务云服务。原始上游快照/未执行 SQL 位于忽略的 .local，后续初始化种子数据仍需审核 OSS 等配置，不把本次运行 YAML 清理等同于全部历史数据已清理。

清理步骤已写入 [sanitize-upstream-config.ps1](../scripts/sanitize-upstream-config.ps1)，[导入脚本](../scripts/import-ruoyi.ps1) 在首次导入时调用它，避免重新引入示例配置。它不修改前端或用户原 n8n 工作流。

验证：19 项配置/n8n 离线测试全部通过；完整父工程 install 成功；10 个源 YAML 脱敏扫描无明文凭据/外部默认服务端点（公开 OpenAPI 联系链接除外），清理幂等性通过，已安装父 POM 缓存也无旧 Maven 监控环境引用。实际 IDEA 同步/平台启动仍未验证。IDEA 需 Reload All Maven Projects，无需创建全局监控密码变量来消除该构建提示。[Maven 环境变量规则](https://maven.apache.org/settings.html)。

## 后端编译
在 Web/backend/ 执行，以下绝对路径是本机 IDEA 自带 Maven：
```powershell
& 'D:\JetBrains\IntelliJ IDEA 2026.2.3\plugins\maven-plugin\lib\maven3\bin\mvn.cmd' -B -ntp -pl ruoyi-admin -am -DskipTests compile
```
本次运行编译成功，32 个 reactor 项目均 SUCCESS，使用 javac release 21；命令未执行测试，也未启动服务。今后可使用另行安装的兼容 Maven，避免把 IDEA 版本路径写入系统 PATH。

## IDEA 找不到内部 BOM / 首次本地安装
若报 Could not find artifact org.dromara:ruoyi-common-bom:pom:5.6.2，先核对完整父工程已导入。该 BOM 是仓库内 ruoyi-common/ruoyi-common-bom/pom.xml，不应把公共镜像中不存在这个内部模块当作外部库版本错误；无需删除 BOM、修改版本或切换镜像来绕过它。

2026-10-13 观察到本机 Maven 默认缓存仅有该版本的 .lastUpdated 失败记录，没有实际 POM；用户 settings.xml 不存在，未观察到 IDEA 显式覆盖缓存路径。已从本项目源码安装 BOM 至默认 .m2/repository。此安装只写本机 Maven 缓存，不发布仓库、修改数据库或启动应用。

新环境出现同类解析问题时，从 Web/backend 执行以下两步；命令要求 Maven 使用 JDK 21。本机可用上文 IDEA 内置 mvn.cmd 的绝对路径代替 mvn：
```powershell
mvn -B -ntp -f ruoyi-common/ruoyi-common-bom/pom.xml -DskipTests install
mvn -B -ntp -pl ruoyi-admin -am -DskipTests install
```
第一步安装独立 BOM，第二步安装后端入口及其所需父 POM/内部模块。仅 compile 不会安装到本地缓存，因此此前编译通过不能证明 IDEA 单独解析模块时已有本地制品。Maven 的本地/远程仓库行为见 [官方说明](https://maven.apache.org/guides/introduction/introduction-to-repositories)。

完成后在 IDEA Maven 面板执行 Reload All Maven Projects；如果界面仍保留失败状态，使用强制重新加载，并确认 Local repository 为本次安装使用的 C:\Users\zeng_weibo\.m2\repository。不同本地缓存不会自动共享安装结果。不要清空整个 .m2 仓库。

本机修复验证：BOM install SUCCESS；父工程 -pl ruoyi-admin -am -DskipTests install 的 32 个 reactor 模块全部 SUCCESS；单独对 ruoyi-admin/pom.xml 执行 -o -DskipTests validate 成功，离线解析不再依赖公共镜像中的内部 BOM。此次测试明确跳过，未启动应用；IDEA 重载及平台登录仍未验证。

## 前端构建
在 Web/frontend/ 执行：
```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org
Copy-Item .env.production.example .env.production
npm.cmd run build:prod
```
首次初始化已生成本地 .env.production 和 .env.development，均被 Git 忽略；示例文件允许入库。已有本地配置时不要覆盖，复制模板命令仅用于首次配置。

开发服务器命令为 npm.cmd run dev，绑定 127.0.0.1:5173；开发代理目标为 localhost:8080。未配置后端运行条件时，前端界面无法完成登录；构建成功不能替代登录验收。

## 前后端联调
本机 node_modules 与 .env.development 已存在。可以在 IDEA 的 Terminal 执行，或另开 PowerShell：
```powershell
Set-Location D:\Work\Vehicle-IoT-Platform\Web\frontend
# 仅首次且没有 node_modules 时，按上文命令安装锁定依赖。
# .env.development 不存在时，复制 .env.development.example 后填入配套本地密钥。
npm.cmd run dev
```
启动次序：MySQL/Redis → 后端 DromaraApplication（8080）→ 前端（默认 5173，以终端实际输出为准）。浏览器访问 http://127.0.0.1:5173，不需要把前端复制到后端，也不需要先安装 Nginx。

前端 .env.development 的 VITE_APP_BASE_API=/dev-api；vite.config.ts 将此前缀代理到 http://localhost:8080 并移除 /dev-api。例如浏览器 /dev-api/auth/code 对应后端 /auth/code，/dev-api/auth/login 对应 /auth/login。代理机制见 [Vite 官方说明](https://vite.dev/config/server-options#server-proxy)。

联调时后端 Controller/Service 打断点，浏览器 F12 → Network 查看请求和响应：连接拒绝先查后端/端口；404 查路径和代理；登录加解密报错查两组配对密钥与开关；权限报错查账号、租户和角色。HTTP 200 还需检查框架 R.code，不能直接视为业务成功。调整前端环境变量后重启 dev 服务。验证码返回成功只证明该路径，不代替完整登录、权限及租户隔离验收。

## 已完成运行准备与下一步
独立项目库/Redis、随机 JWT/RSA/账号凭据、前后端启动及 31 项登录/权限/用户和缓存隔离验证已完成。经清理的初始化 SQL 位于 Web/backend/dev/sql；带有实际凭据的初始化补充只在忽略目录生成。完整重建、IDEA 导入及验证命令见本文件和 [本地运行](local-platform.md)。

下一步根据真实样本确认车辆字段、文件格式和导入规则，再分配车辆档案、列表、基础仪表盘及导入结果查询任务。浏览器/IDEA Debug 交互、文件/OSS及自定义业务隔离还未验证。

## 验证边界
全局 Java 环境、前端 build:prod、完整 36 模块 clean install 与 IDEA Java 21 导入通过；此前 19 项配置/n8n 离线测试与 17 项 n8n 专项/健康检查通过。本次基础平台实际启动、数据库/Redis、31 项经前端代理的登录/角色/双租户用户和缓存验证通过。浏览器端到端、IDEA Debug 交互、独立 TypeScript 检查、车辆/文件/业务扩展隔离未验证，不把基础用户范围扩大为完整 SaaS 验收。

本地构建日志和原环境备份在 .local/，不入库；源码、锁文件、许可证和文档未暂存、提交或推送。

## G-BOS 2.0 当前启动入口（2026-11-09）

仅适用于本次统一网站的实际后端：E:/Projects/IDEA_Projects/P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend/pom.xml。
IDEA打开此单工程，SDK21，运行com.wisdommotor.gbos.GbosApplication，模块gbos-backend；本机私有配置名G-BOS 2.0 - Local。
先在统一web目录运行scripts/prepare-idea-backend.ps1，再在IDEA运行。网站5175，Java8084，MySQL23308/gbos2_task043，Redis26381/DB1。
构建使用上级build.ps1或mvn package，产物target/gbos-backend.jar；完整运行变量见backend/README.md。这里不改动此前总台和旧站的启动方法。

## TASK-055 当前唯一开发入口

旧gbos2-review与旧Web/backend、Web/frontend、Web/G-BOS工程已按用户清单归档清理。
使用E:/Projects/IDEA_Projects/P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend/pom.xml；项目根运行Start-Gbos.ps1。
Docker依赖位于deploy/local，项目名gbos，容器gbos-mysql和gbos-redis。其余历史路径以旧任务记录为准。

## TASK-056分包后的缓存配置

IDEA主类和模块不变，刷新项目即可看到领域子包。本机私有IDEA/JAR配置及配置示例现使用GBOS2_REDIS_DATABASE=2，避免旧完整类名缓存；DB0/DB1保留，不执行flush。当前运行包已更新，需要重新登录。
