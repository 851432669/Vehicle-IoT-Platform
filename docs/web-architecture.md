# Web 前后端分层架构

最后更新：2026-10-15

TASK-023：5174公开官网增加/vehicles与/vehicles/:id。UI组件在presentation/gbos/website，车型页面在presentation/gbos，公开目录适配器在infrastructure/gbos，查询/推荐在application/gbos，类型/图片/website.css在shared/gbos。目录为公开产品内容，不与业务车辆模型或租户数据混用；无后端接口/表变更。FleetConsole路由按需加载，私有守卫不变，详见[公开官网契约](../Web/G-BOS/api/contracts/public-website.md)。

TASK-019正式界面：总台公开介绍/登录/指标页位于presentation/views/saas，CorporateShell为实际布局；旧index/login/layout入口是薄适配。G-BOS公开CompanyIntro、Login、FleetConsole和FleetMap均在presentation/gbos，主题为shared/gbos/soft.css。两站main.ts分别装配主题；公开路由不调用私有API，应用与基础设施层既有认证/业务契约未变。详见[正式UI说明](ui-rollout.md)。

临时 n8n 集成位于 Web/backend/ruoyi-admin 的 org.dromara.web.integration.n8n，采用 Controller → Service → HTTP client；BO/VO 定义契约，security 核对登录身份，store 使用 Redis 保存批次归属。它调用已有外部上传服务，不新增未知车辆表或空 Mapper，详见 [接入说明](integrations/n8n.md)。

确认依据：用户要求网页工程统一放入 Web，后端按 MVC 分层、前端也建立分层；见 ADR-006。该文档描述实际目录与后续编码约束，不表示已完成运行验收。

## 工程位置
```text
Web/
├── backend/
│   ├── pom.xml
│   ├── ruoyi-admin/
│   ├── ruoyi-modules/
│   ├── ruoyi-common/
│   └── ruoyi-extend/
└── frontend/
    └── src/
        ├── app/
        ├── presentation/
        ├── application/
        ├── infrastructure/
        └── shared/
```

## 后端：REST MVC + Service/Mapper 分层
| 层次 | 实际目录示例（ruoyi-system） | 职责 |
| --- | --- | --- |
| Controller | src/main/java/org/dromara/system/controller | HTTP、校验、权限、调用业务层 |
| Service | src/main/java/org/dromara/system/service 与 service/impl | 业务规则、事务、租户与数据权限编排 |
| Persistence | src/main/java/org/dromara/system/mapper 与 resources/mapper | ORM、SQL、持久化查询 |
| Model | src/main/java/org/dromara/system/domain | 数据实体 |
| Input | domain/bo | 请求和业务输入 |
| View data | domain/vo | 响应投影与展示数据，使用统一 JSON 响应 |

Controller → Service → Mapper → 数据库是业务请求主路径，实体/BO/VO 按用途在各层传递。RuoYi 原本已采用这套结构，本次迁移保留其 Java 包名和模块结构，没有新建空目录假装重构。

后端不渲染网页模板：MVC View 使用 JSON/VO 返回，前端 Vue 负责显示；View 与数据库 Entity 的职责不同。租户、鉴权和数据权限能力沿用 ruoyi-common，新业务必须通过既有上下文验证。

## 前端：五层结构
| 层 | 实际内容 | 用途 |
| --- | --- | --- |
| app | main.ts、App.vue、permission.ts、router、plugins | 启动、路由、全局插件装配 |
| presentation | views、components、layout、directive、utils | 页面、UI 组件、交互和布局 |
| application | store、hooks、services | 状态、业务用例与权限/字典/标题服务 |
| infrastructure | api、http、security、realtime、storage | 端点请求与 DTO、HTTP 拦截器、令牌/加密、SSE/WS、缓存 |
| shared | config、types、enums、lang、assets、utils | 共享配置/契约、语言、资源与通用工具 |

新业务的通常调用关系：页面交互 → application 用例/状态 → infrastructure API → 后端。纯查询页面可调用类型化 API；不在页面复制 HTTP、token 和加密实现。app 装配整体，shared 提供基础共享能力。

实际迁移保留了上游 request 拦截器对 Pinia 用户状态、router 和通知 UI 的依赖。这是兼容性边界，五层目录不等于已消除历史循环依赖；本次没有改动其行为或宣称严格单向依赖全部成立。

## 入口与资源配置
- index.html 入口：/src/app/main.ts。
- Vite @ 别名继续指向 src，导入前缀反映实际层次。
- 动态页面 glob：presentation/views/**/*.vue；服务端菜单的组件字符串保持原协议。
- 自动导入声明：shared/types/auto-imports.d.ts、shared/types/components.d.ts。
- SVG 图标：shared/assets/icons/svg；开发配置继续绑定 127.0.0.1:5173 并代理 localhost:8080。

## 开发规范与交接
ADR-012最新实现：5173总台与5174G-BOS是独立网站。G-BOS前端实际活动代码在app/gbos、presentation/gbos、application/gbos、infrastructure/gbos、shared/gbos；旧布局/store/菜单/演示副本已移入忽略的.local/gbos/legacy-frontend，不进入新src或构建。认证纯工具保留infrastructure/security/crypto.ts和jsencrypt.ts，后端认证/验证码复用。当前两站间唯一新增通道是专用汇总流量接口，不是iframe、共享路由或传递业务Token。

2026-10-14确认总台下属自有G-BOS独立业务入口（ADR-010），进一步确认独立后端/数据库、密码+验证码、域名后置（ADR-011）。新增工程Web/G-BOS/backend与frontend，继承MVC与五层；自有接口/只读调研记录进入Web/G-BOS/api。原Web/backend/frontend保留，指标总台尚未实现，身份/指标通道与生产部署仍待设计。详见 [G-BOS运行](../Web/G-BOS/README.md)和 [自有平台规划](research/gbos/platform-plan.md)。

对应规则见 [后端 AGENTS](../Web/backend/AGENTS.md)、[前端 AGENTS](../Web/frontend/AGENTS.md)。运行命令见 [开发入口](development.md)，总体选型见 [系统架构](architecture.md)。

迁移没有实现新的车辆功能，也未执行应用启动或数据库变更。构建验证和文件完整性检查记录在本次 TASK-006；TASK-005 的运行/登录/隔离验证仍待执行。

## G-BOS模拟版分层（TASK-016）
后端gbos-admin的web/simulation包含controller、service、mapper及domain/bo/vo。模拟JSON状态与实际system账号表分开，Mapper显式使用可信登录tenant_id谓词；服务处理枚举/关联/范围/状态转移，Controller声明权限。快照VO只含模拟业务白名单，不含账号/配置。前端app/gbos注册21项产品路由，presentation/gbos/FleetConsole和FleetMap负责交互，application/gbos/simulation负责状态和跨账号缓存清除，infrastructure/gbos/auth负责认证/CRUD传输，shared/gbos/catalog定义模拟类型和报表工具。正式车辆模型不以本模拟契约替代。

## G-BOS工作流分层（TASK-017）
沿用web/integration/n8n的Controller→Service→LegacyN8nClient，RedisN8nBatchStore只保存本站账号批次/回执，domain/vo明确连接/上传视图，不加载旧工作流私有数据库。前端WorkflowPanel负责表单/显示，application/gbos/workflows负责顺序上传/状态/跨账号过期响应清理，infrastructure/gbos/workflows与auth提供HTTP/multipart，shared/gbos/workflow-types和workflow-rules为纯类型/规则。工作流不是模拟数据，业务模拟标识只显示在模拟页面；旧编排器独立登录。

## G-BOS 2.0 前端（2026-10-28）
新增Web/G-BOS 2.0/frontend，复用旧G-BOS固定依赖、共享认证类型和加密工具，重建app/gbos路由、presentation/gbos工作台和三组业务视图、application/gbos业务用例、infrastructure/gbos类型化认证/API及shared/gbos规则/样式。默认5176代理8082，独立会话键。18项测试、类型/构建及31项合成浏览器检查通过，真实HTTP联调未验证。[气泡按钮与数据映射](../Web/G-BOS%202.0/docs/前端视图与气泡按钮.md)。


## TASK-037本地模拟读适配（2026-11-06）

统一web工程增加显式开关控制的本机合成事实读取：HTTP控制与原身份/资产范围集成，simulation业务服务负责查询、聚合及评分，store文件仓库负责按偏移读取。只为本地演示，不替换Java MVC、正式持久化或遥测技术选型。100个业务车辆ID由原后端API创建/保留；360万历史点保存在被忽略的私有文件库，原报警仍由原服务提供，其他写操作不被模拟截获。星环iframe不持认证凭据，经指定父窗口接收同一授权快照。见[运行边界](../Web/G-BOS%202.0/web/README.md)。


## TASK-039统一站点账号边界（2026-11-06）

5175的Next BFF新增账号控制器→账号业务服务→原生API仓库适配器，继续复用8084兼容服务的数据库、认证和租户/资源范围。前后端共用两类身份纯策略；服务端实时getInfo检查与只读白名单位于模拟适配之前。原生用户/角色/组织管理代理关闭，账号仅从固定业务服务写入。不存在新增账号存储、Controller直接SQL或自动数据库迁移；服务不持久缓存身份，管理写入后按目标租户及用户核实并撤销旧会话。细分权限后续另行规划，[验证](../Web/G-BOS%202.0/web/verification/accounts039.md)。
