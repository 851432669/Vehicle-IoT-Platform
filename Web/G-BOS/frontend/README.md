# G-BOS全新产品前端

ADR-012：独立5174业务网站。Vue3/TypeScript/Vite/Pinia，自有官网、登录、空间追踪、遥测仪表盘、规则/告警/报告工作区；不加载RuoYi布局/管理菜单/store/插件或演示页。实际业务数据未接入时明确显示空态。

源码五层位于各层gbos目录，认证纯工具保留infrastructure/security。旧副本移至忽略的.local/gbos/legacy-frontend，原5173源代码独立保留。

运行npm run dev，严格检查npm run typecheck，构建npm run build:prod。npm test验证展示偏好；本地实时认证测试需GBOS_LIVE_TEST=1和两站服务，勿用于生产。

[运行说明](../README.md)、[设计依据](../../../docs/research/gbos/interface-reference.md)、[两站汇总指标](../api/contracts/site-metrics.md)。MIT来源保留LICENSE；公司内容、底图/真实数据、规则执行、AI/报告仍待补齐。
