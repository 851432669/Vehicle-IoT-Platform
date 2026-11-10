# 系统架构与技术选型

TASK-028 / ADR-015：5173登录主页改为流量座舱，星环地球位于/traffic/globe，原真实指标管理视图保留/metrics。所有新增主机/地区/历史/P95数据先模拟，继续Vue主工程+隔离展示产物，无新增后端采集或业务数据通道；[模型与运行边界](traffic-operations.md)。

TASK-027展示增量：5173 `/traffic` 通过opaque-origin沙箱加载AgentCockpit固定MIT前端源码的独立浏览器预览。React仅为该展示产物的构建依赖，总台主工程保持Vue，不新增Go/Wails运行时、后端、数据库或业务访问；全部数据模拟，来源/构建/消息边界见[效果契约](traffic-observatory.md)。

项目协作按ADR-018使用master（稳定/发布、GitHub默认）、dev（集成）与每任务从最新origin/dev新建的dev-a/...、dev-b/...短分支。A/B均为ZCode，同机A与Codex使用独立worktree，角色配置按worktree隔离。Codex审查通过后squash合dev并维护dev-rNNNN附注标签；用户批准发布后dev→master使用merge commit，正式版本独立维护。目前本地钩子仅防误操作，同账号尚无服务端agent身份隔离；应用架构不变。[分支与版本说明](git-workflow.md)。

TASK-023官网增量：5174新增公开车型目录/详情、产品图文导航、精选轮播与本地公开搜索；六类产品图片核对官网来源并优化为本地素材。仅前端页面路由与公开目录，未新增API、业务表或身份通道；内部工作台按需加载且守卫保留。具体数据/边界见[公开官网契约](../Web/G-BOS/api/contracts/public-website.md)，不改变既有已接受架构决策。

TASK-019界面更新：两站根路径/为公开介绍，私有工作台仍为总台/index与G-BOS/workspace/*，沿用独立认证和既有API。5173企业简洁、5174柔和紫色，公开介绍采用各自配色视差滚动，不调用业务/指标API。实现与来源见[正式界面说明](ui-rollout.md)，未改变ADR-011/012/013隔离架构。

最后更新：2026-10-22

## 实际实现
TASK-017：G-BOS直连旧n8n/VCU外部辅助服务，复用已有MVC适配器；前端增加工作流组（七组21业务之外的第22项）。本地管理员/绑定租户启用健康和ZIP上传，归属与回执存在G-BOS专用Redis，以JSON字符串编码，默认24小时/最近32项；模型/邮件执行关闭。总台仅收汇总指标，不共享工作流身份。仍为Spring Boot模块化单体+独立辅助服务，没有接入Spring Cloud。正式多企业工作流和结果模型仍待设计，[接口契约](../Web/G-BOS/api/contracts/n8n.md)。

最新TASK-016/ADR-013：G-BOS的七组21项菜单使用独立模拟业务契约，模拟数据存专用gbos_simulation_state（tenant_id主键+JSON），读写按登录租户和后端权限隔离。Controller→Service→Mapper及动作BO/快照VO保持MVC分层，前端各层gbos目录新增业务状态/页面/目录定义。Leaflet1.9.4地图与合成三天轨迹、运营状态/CRUD/报表已实现；用户/角色/组织为真实本地权限接口。该单实例演示状态不作为正式高并发/时序/设备模型；真实协议、部门级车辆权限、规则/AI/发送待设计。详见[模拟契约](../Web/G-BOS/api/contracts/simulation.md)。

最新纠正（ADR-012 / TASK-014）：Web/frontend:5173和Web/backend:8080是独立指标总台；Web/G-BOS/frontend:5174和backend:8081是独立车联网业务站。5174已重建自己的官网、登录、路由、导航和空间/遥测/事件工作区，只复用认证协议与纯加密工具。总台仅通过专用只读指标通道查看站点请求数、HTTP状态、输出字节和延时，业务凭据与数据不共享。指标详情见 [两站契约](../Web/G-BOS/api/contracts/site-metrics.md)，界面参考见 [设计依据](research/gbos/interface-reference.md)。当时实际地图/遥测/规则/AI/报告尚未接入；当前模拟实现以上文TASK-016为准，真实设备仍未接入。

历史TASK-013：2026-10-14新增Web/G-BOS/backend与frontend独立工程（ADR-011），沿用JDK21/Spring Boot与Vue五层；gbos-* Maven制品与旧工程分开，MySQL/Redis分别有独立账号/凭据/数据卷，端口8081/5174/23306/26379。账号密码+RuoYi图形验证码、租户用户权限与缓存完成本地基础验证，域名后置。详见 [G-BOS运行](../Web/G-BOS/README.md)和 [自有接口](../Web/G-BOS/api/contracts/auth.md)；当时指标总台尚未实现；当前以TASK-014上文为准，真实公司内容和车辆/设备/AI/报告仍待补齐。

历史TASK-010：Web/backend与Web/frontend为匹配RuoYi5.6.2，复用租户/用户/角色基础，尚无自定义车辆/导入业务。独立MySQL/Redis本地运行，TASK-010的37项基础/中文/双租户/路由验证通过；没有独立指标总台、公开公司官网或线上部署。候选SaaS结构与现有业务底座需区分。

2026-10-13 已按用户授权配置全局 JDK 21，新进程验证通过，详见 [环境核查](environment.md)。项目采用 Maven，Java 编译基线为 21；固定上游 POM 的 Spring Boot 版本为 3.5.15，原总台前端 Vue 3.5.30 + Vite 7.3.2 + TypeScript 5.9.3 + Element Plus 2.13.5；新G-BOS不加载Element Plus，使用Vue/Pinia/Leaflet及自有界面。具体依赖锁定以 POM 与 package-lock.json 为准，不擅自升级。

## 规划方向
2026-10-14用户确认自有G-BOS从属于只接汇总运维指标的总台，学习Traccar定位/轨迹/围栏/驾驶行为/告警/报表、ThingsBoard遥测/仪表盘/规则/告警、Fleetbase实时追踪（ADR-010）；随后确认独立后端/数据库、账号密码+验证码与Web/G-BOS工程目录（ADR-011）。见 [自有平台规划](research/gbos/platform-plan.md)。产品站与企业站映射、总台指标白名单/身份与生产部署见 [SaaS结构](saas-structure.md)，ADR-009剩余细则仍待确认；指标总台及模拟业务当前实现以上文TASK-014/016为准，生产及实车设计仍待确认。

SaaS、基础平台范围和 RuoYi 底座已确认（ADR-002/004/005）。以下区分初始化基线和后续候选能力，源码存在不代表已通过运行验收。

| 层次 | 规划方向 | 状态与待确认内容 |
| --- | --- | --- |
| 后端 | RuoYi-Vue-Plus 5.6.2 / Spring Boot 3.5.15 / Java 21 / Maven | 底座已确认并初始化；自定义车辆模块待设计 |
| Web 前端 | 匹配 plus-ui，Vue 3 + TypeScript + Vite + Element Plus | 已初始化 Web/frontend/，依赖以锁文件为准 |
| 业务数据 | MySQL | 本地 8.4.11、独立库已初始化；生产版本、车辆模型和迁移方案待确认 |
| 缓存 | Redis | 本地 7.4.11、独立密码实例已验证；生产部署和新业务缓存边界待确认 |
| 遥测数据 | 时序数据库；Apache IoTDB 候选 | 待确认：引入阶段、产品、数据量、保留期与查询需求 |
| 工作流 | 临时复用原 vcu-workflows n8n 链（ADR-007） | 曾通过旧链健康，最新观察旧容器已停止；实际平台禁用状态/普通租户拒绝已验证，正式批次和多企业流程未完成 |
| AI | RAG、Agent、异常分析；Dify + LLM 候选 | 待确认：模型、检索存储、数据权限、成本与验收指标 |
| 客户端 | Web、Windows、Android、iOS；Tauri 2 与 Capacitor 候选 | 待确认：首期范围、原生能力、共享代码与发布方式 |
| 车辆接入 | MQTT / HTTP / Excel 候选；来源可能为 CAN、VCU、BMS、GPS | 待确认：实际设备协议、网关、消息传输与字段映射；来源类型不能代替网络协议 |
| 身份与权限 | 复用 RuoYi 的 Sa-Token、MyBatis-Plus 与租户模块 | 基础登录/角色/用户和缓存双租户检查通过；车辆/文件等新业务与产品角色矩阵待验证/确认 |
| 部署 | Docker Compose + Nginx 候选 | 待确认：适用阶段、环境、备份、可用性、监控与 SaaS 运维能力 |
| 地图/图表/3D | MapLibre GL JS / ECharts / Three.js 候选 | 待确认：地图与瓦片来源、许可、性能；3D 是否进入产品范围 |
| 文件存储 | 未指定 | 待确认：后端、租户访问控制、导入文件与报表生命周期 |

## 拟议业务边界
附件建议采用模块化单体，按接入、计算和团队规模再拆分。核心车辆业务由自有 Spring Boot 系统负责，工作流、RAG 和 Agent 为扩展能力。该技术边界记录为 ADR-003 待确认，尚未实施。

拟议模块包括车辆档案、数据导入/接入、实时状态、遥测历史、故障/规则、GPS、报表与告警处置。共享 API 服务不同客户端；车辆接入认证与企业用户登录属于不同信任边界，具体方案待确认。

| 处理职责 | 附件建议 | 待确认内容 |
| --- | --- | --- |
| Excel/压缩包解析 | Java 或 Python 批处理 | 文件样本、选择语言、资源限制、错误行、重复和重试 |
| 故障变化及持续时间 | Java 核心业务服务 | 事件时间、迟到/乱序/重复数据、恢复和聚合口径 |
| 遥测历史 | 时序存储 | 是否首期引入、基准测试、隔离和留存 |
| 统计汇总 | SQL 或分析任务 | 查询成本、时间窗口及租户过滤 |
| 定时报告与系统联动 | n8n | 不以逐条编排原始遥测作为默认设计；失败与重试边界待验证 |
| 知识检索与解释 | Dify / RAG | 资料权限、引用、评估与不可用时的行为 |
| 综合查询与执行 | Agent | 工具鉴权、租户上下文、审计与人工审批 |

建议使工作流/AI 不可用时仍可使用核心车辆管理、查询和规则告警；告警通知可重试但不回滚核心事件。调用协议、异步队列和故障恢复方式尚未选择。

## SaaS 隔离设计约束
产品面向多家企业已确认。租户数据与权限的详细设计尚未完成，以下为落实隔离要求的设计检查点：
1. 服务端从已认证身份及有效企业成员关系确定租户，不信任客户端单独提供的 tenantId；是否允许多企业切换待确认。
2. 数据访问、缓存键、文件路径与下载鉴权、导出任务、实时订阅、规则及后台任务均须携带有效租户上下文。
3. 知识库检索与 Agent 工具也须校验租户和资源权限，不能仅靠提示词实现隔离。
4. 平台运维与企业管理员职责分开；跨企业访问须有明确授权并可审计。
5. G-BOS与原平台使用独立后端和业务数据库；G-BOS站内沿用RuoYi tenant_id隔离基础。每企业独立数据库/schema或客户专属部署仍待确认，不把站点独立数据库当作每租户独立数据库。
6. 编码后的验收需覆盖A/B越权、标识猜测、缓存、文件、导出、后台任务和实时订阅；用户/权限/参数缓存已有本地验证，其余业务和站点/总台边界未验证。

## 第一阶段待确认
1. SaaS 首期范围已确认为基础平台，详细客户/字段/角色/导入验收仍待补齐。
2. 用户已确认网页工程集中在 Web/backend、Web/frontend；MVC 与前端层次见 [Web 分层架构](web-architecture.md)，不再保留根目录两套工程。
3. 固定版本、本地数据库/Redis、运行配置和应用启动已验证；生产部署与车辆业务仍待设计。
4. 车辆唯一标识、遥测字段、故障定义、数据来源和数据规模。
5. 数据库与设备接入方案；离线、迟到、重复和异常数据处理原则。
6. 租户隔离策略、租户内角色矩阵、平台运维权限、性能和部署要求。
7. RuoYi 5.6.2 源码/许可证已核对，本地登录/角色/用户与缓存隔离已测试；其他资源和业务隔离仍须逐项验证，见 ADR-004/008。

## 固定版本与初始化差异
来源与提交见根目录 THIRD_PARTY_NOTICES.md。5.6.2 源码存在 ruoyi-common-tenant，配置 tenant.enable=true；官方 6.0.0 说明移除多租户，升级不可只跟随默认分支。本次独立本地环境见 ADR-008 和 [本地运行](local-platform.md)，不替代生产架构选型。

源码示例凭据仍为占位符；本地已生成前后端配套 RSA/JWT/随机密码，放在忽略文件与运行环境，没有关闭接口加密或租户鉴权。已在独立库执行清理后的种子 SQL，未执行原始默认凭据/外部 OSS 种子。Web/frontend/ 使用 npm 锁文件，开发绑定 127.0.0.1:5173，代理目标为后端 localhost:8080。

2026-10-13 补齐外部配置清理：监控凭据移出 Maven POM，只在 Spring 运行时读取；监控/任务客户端默认关闭，短信与第三方登录不注册示例供应商，邮件配置空默认且禁用，注释示例密钥已移除。SocialProperties 初始化空供应商 Map；19 项专项配置/离线回归通过。可选模块与核心鉴权仍保留，不把配置清理当作 SaaS 运行隔离验收。详见 [开发入口](development.md)。

## Web 分层（已确认，ADR-006）
后端采用 REST MVC + Controller/Service/Mapper/Domain 分层，View 通过 JSON/VO 返回给 Vue；保留现有上游模块。前端实际分为 app、presentation、application、infrastructure、shared，入口与动态路由、类型/图标生成路径已同步。详细职责、实际兼容依赖与下级规则见 [Web 分层架构](web-architecture.md)。

## n8n 临时扩展（已确认，ADR-007）
用户明确允许暂时复用已有工作流。后端 integration/n8n 采用 Controller → Service → HTTP client，调用旧 vcu-ingest 的批次/ZIP 上传/启动协议；核心 CRUD 不依赖其在线状态。接入与执行默认独立关闭，只有平台管理员在配置的单一租户内可调用，批次归属经 Redis 校验。

旧系统没有完整 SaaS 数据模型，不能直接作为多企业正式方案。适配层不改写旧工作流、数据卷、凭据和共享历史数据库；已验证本地协议、访问保护及实际两服务健康，17 项专项测试通过。原四容器已恢复，没有触发正式批次；真实平台登录/Redis 和正式分析联调待完成。详细配置与外部效果见 [接入说明](integrations/n8n.md)。ADR-003 中其他计算、AI 与部署设计仍待确认。

## 变更流程
重要技术选择使用 [决策模板](templates/decision.md)，追加到 [决策记录](decisions.md)。候选方案先标记“待确认”；获得确认后记录依据并更新本文件，再实施。

## G-BOS 2.0 本地开发工程（2026-10-28）
用户明确授权新增Web/G-BOS 2.0目录。新工程复用认证/租户底座，业务代码置于backend/gbos-modules/gbos-business，沿用Controller/Service/Mapper/Domain/BO/VO。Maven坐标org.dromara.gbos2，端口候选8082，数据与密钥使用GBOS2变量。当前为部分实现和编译产物，运行环境、迁移与全功能尚未验收。具体状态见[2.0入口](../Web/G-BOS%202.0/README.md)，版本说明待用户确认后才允许提交推送。


## 统一网页装配（TASK-035，2026-11-06）

用户明确要求三个页面统一目录和端口。新增Web/G-BOS 2.0/web：Vue官网/登录构建为静态产物、React工作台由Next提供，并同源装载earth-globe独立模拟大屏；浏览器只使用5175。身份沿用已有GBOS2验证后端的同源BFF/HttpOnly Cookie，不采用官网旧sessionStorage Token。内部后端回环8084及其隔离数据库/Redis保持；原Web/G-BOS 2.0/backend/frontend契约重构与总台工程保留。此变更为网页集成，不改变生产存储/中间件选型。

## G-BOS 2.0 单工程 MVC（2026-11-09，ADR-019）

用户选择将G-BOS 2.0 Java后端整理为单一Maven Spring Boot JAR，按controller/service/mapper/domain/config分包，common保留共享基础设施。实际源码位于P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend。沿用MyBatis-Plus与Sa-Token，不改变总台和其他G-BOS工程。网站BFF仍有账号适配、头像和模拟库服务，尚未全部迁入Java。详情见TASK-054。

## 2026-11-09 目录归并结果（TASK-055）

G-BOS 2.0源码唯一位于Vehicle-IoT-Platform/Web/G-BOS 2.0/backend与web；旧总台、旧G-BOS和临时工作区源码已压缩归档。技术架构仍为ADR-019单工程MVC和统一网页BFF，部署配置集中在deploy/local及deploy/production。CAN/VCU和n8n保持独立，不随旧Web目录清理。

## MVC领域子包（2026-11-09，TASK-056）

各层在business/system下按fleet、alarm、telemetry、account、organization等领域对应分包；实体的BO/VO随领域组织，共享工具按用途分组。单工程与Controller→Service→Mapper边界保持，当前单个生产叶子包最多8个Java文件。完整职责见[分包说明](../Web/G-BOS%202.0/docs/后端分包说明.md)。
