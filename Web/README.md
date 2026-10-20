# Web 平台

网页前后端统一放在本目录。已确认采用 RuoYi-Vue-Plus 与配套 Vue 前端；源码导入和编译不等于业务运行验收。

```text
Web/
├── backend/       # Spring Boot / Maven，REST MVC + 业务/持久化分层
├── frontend/      # 原有Vue / TypeScript底座
├── G-BOS/         # 独立业务网站：backend/frontend/api/scripts
└── design-preview/ # 两站UI独立候选，静态5175
```

- 后端在 IDEA 中导入 [backend/pom.xml](backend/pom.xml)。
- 后端分层规则：[backend/AGENTS.md](backend/AGENTS.md)。
- 前端分层规则：[frontend/AGENTS.md](frontend/AGENTS.md)。
- 详细职责与依赖说明：[Web 分层架构](../docs/web-architecture.md)。
- 编译、启动条件：[开发入口](../docs/development.md)。
- [两站UI样例](design-preview/README.md)：默认保留03极光与06/07/08新风格，两站工作台/登录页，正式方向待选择。

项目级需求、进度、决策和任务仍集中在根目录 docs/、tasks/，不在两端重复维护。

2026-10-14用户确认G-BOS独立后端/数据库、账号密码+图形验证码登录、域名后置（ADR-011）。新站开发入口见 [G-BOS](G-BOS/README.md)，接口记录位于 [G-BOS/api](G-BOS/api/README.md)。原有工程保留；指标总台还未实现。
