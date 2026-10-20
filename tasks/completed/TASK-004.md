# 当前开发任务

## TASK-004：全局 JDK 配置与基础框架初始化
- 创建日期：2026-10-13
- 最后更新：2026-10-13
- 状态：已完成
- 负责人：Codex
- 需求来源：用户允许修改全局环境、确认首期基础平台并选择 RuoYi-Vue-Plus。
- 关联需求：REQ-001、REQ-002、REQ-008 的 Web 部分、REQ-009、REQ-015。
- 关联决策：ADR-004、ADR-005 已接受；ADR-003 仍待确认。

## 目标与范围
配置 JDK 21 持久环境；统一基础平台首期范围；初始化固定、可构建的 RuoYi 前后端。此任务是底座初始化，不是整个首期平台交付。
不卸载 Java 8，不改已有数据库，不创建账号，不关闭鉴权/租户/加密，不发布站点，不提交或推送。

## 实施结果
- 备份原 Java 设置到忽略的 .local/；UAC 管理员脚本设置系统 JAVA_HOME/PATH，再设置当前用户 JAVA_HOME；旧 PATH 条目保留，用户 PATH 未改。
- 新进程默认 java/javac 为 Microsoft 21.0.12.1，JAVA_HOME 指向 D:\jdks\ms-21.0.12.1。
- 首期基础平台、采用 RuoYi 底座已确认并同步文档；详细车辆字段和导入样本未确定。
- 官方 6.0.0 移除多租户；固定后端 v5.6.2 提交 8136a0191a2258c0e1b36a8146a1c5ebc070c139，匹配前端 v5.6.2-v2.6.2 提交 d0d451967676707021b9857df529c395b27e90a7。
- 初始化 backend/frontend，保留 LICENSE；后端 Java 编译基线 21，前端生成 npm 锁文件。
- 上游运行示例凭据替换为环境占位符，前端 RSA 值留空；未导入数据库种子/部署脚本。
- 原有四个空目录保留；上游 Git 历史仅在忽略快照中，不嵌入正式工程。

## 验收条件
- [x] 检查现有规则、Git、进度和源码状态，保留已有内容。
- [x] 按明确授权修改并备份全局 Java 设置，新进程验证通过。
- [x] 记录首期基础平台与 RuoYi 决策，区分范围确认与实际交付。
- [x] 固定匹配上游版本/提交，核对租户源码并保留许可证。
- [x] 初始化前后端，替换运行示例凭据并保留依赖锁文件。
- [x] Java 21 后端编译与前端生产构建通过。
- [x] 检查项目文档、编号引用、忽略规则和初始化配置。
- [x] 同步进度、归档本任务并记录下一步。

## 改动文件
新增 backend/、frontend/、THIRD_PARTY_NOTICES.md、scripts/configure-java21.ps1、scripts/import-ruoyi.ps1、docs/development.md；更新 .gitignore、README、架构、需求、决策、路线图、来源、环境、API、进度及任务文档。
另修改系统 JAVA_HOME/PATH 与当前用户 JAVA_HOME；本地备份、日志、依赖和构建产物不入库。

## 验证结果
- 管理员配置脚本结果 Status=success；核对持久环境后启动新 PowerShell，java/javac 均为 21.0.12.1。
- IDEA Maven：-B -ntp -pl ruoyi-admin -am -DskipTests compile，通过，32 个 reactor 项目 SUCCESS，release 21。
- npm install --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org，通过。
- npm run build:prod，通过，退出码 0，生成 frontend/dist/index.html。
- 项目文档与配置：归档后检查 21 个项目 Markdown 文件、55 个相对链接、16 项需求及 5 个决策，零错误；YAML 凭据占位符检查通过，npm 锁文件可入库，环境备份/本地凭据/构建产物被忽略。DromaraApplication.class 与 frontend/dist/index.html 均存在。
- 单元/集成测试、TypeScript 独立类型检查、应用启动、数据库登录、登录/租户隔离及车辆/导入业务：未验证。
- 上游依赖存在弃用提示，未自动升级或修改无关业务源码。

## 剩余问题与下一步
底座构建完成后，下一可用编号 TASK-005：准备独立本地开发数据库/Redis/运行密钥，验证启动、登录、权限与租户隔离。随后确认车辆和导入契约再实施业务。旧进程需重启继承全局环境；本次不自动重启用户应用。

