# TASK-037：总台真实指标断流恢复与快照状态

- 创建日期：2026-10-24（Asia/Shanghai）
- 最后更新：2026-10-24
- 状态：已完成（PR #9合dev，dev-r0004；按原任务49项历史类型基线无新增验收）
- 负责人：ZCode B
- 关联需求：REQ-018 / REQ-024
- 关联决策：ADR-012（两站隔离）、ADR-017/018（分支协作）
- 关联 Issue：[#7](https://github.com/851432669/Vehicle-IoT-Platform/issues/7)

## 背景与目标

静态发现（dev@bbbbe41）：`Web/frontend/src/presentation/views/saas/Dashboard.vue` 的 `refresh()` 在 catch 分支执行 `clearInterval(timer)`，任何一次失败（含瞬时网络错误）都会永久停止轮询；手动刷新成功后没有任何代码路径重新启动定时器。

目标：`/metrics` 真实累计指标入口在临时网络/服务错误后能自动恢复；清晰区分当前成功样本、最后成功但已陈旧的快照和暂无数据；不把采集失败写成业务网站离线。

## 复现（先于修复运行）

`tests/metrics-polling.test.ts` 第一个用例按 dev@bbbbe41 的 Dashboard 策略搭建可运行复现（固定10秒间隔、catch清除定时器、手动刷新不重臂）：一次失败后 attempts 永久停在 3，120 秒内无任何新请求。该用例在修复代码之外复现缺陷，不把静态发现当作已运行复现。

## 实现要点

- 新增 `application/services/metrics-polling.ts`：纯状态（快照/最后成功时间/失败类型/连败次数/halt原因）+ 可注入时钟与传输的轮询控制器 + `connectDocumentVisibility` 接线。展示状态派生为 idle/live/degraded/stale/halted。
- 可恢复失败（网络错误、HTTP 5xx）：有上限退避 10s→20s→40s→60s（封顶），成功后回到正常 10 秒采样；单飞行请求，定时器与手动刷新不重复。
- 401/403（含 RuoYi 会话过期字符串拒绝）与 `ops:site:view` 缺失：halt 停止自动与手动重试，权限/会话由既有机制处理。
- 快照陈旧为纯展示阈值（>2 个正常周期，20 秒，非 SLA）；首次失败显示未知（无快照时显示"—"，不清零）；采集失败文案均注明"业务网站独立运行，这不代表业务网站离线"。
- 隐藏页暂停、可见恢复并补上过期采样；卸载清定时器并以会话序号丢弃迟到响应。
- 新增 `application/hooks/useMetricsPolling.ts` 绑定组件生命周期；Dashboard.vue 移除内联轮询逻辑，仅消费状态。

## 范围与非目标

- 允许修改：Web/frontend 的 Dashboard.vue、application 层新服务/hook、tests、本记录。
- 非目标：未改 Web/G-BOS、后端、静态 AgentCockpit 源码与公开模拟预览；未把真实指标接入流量 Canvas；未制造真实 P95/地区/主机/历史数据；未改 VERSION/CHANGELOG/docs/releases/共享进度文件；未顺带修复 49 项历史类型错误。

## 验收条件

- [x] 复现测试先行：旧策略一次失败后轮询永久停止（可运行证据，非规划）。
- [x] 成功→失败→自动恢复，退避有上限，恢复后回 10 秒采样，无并发请求风暴。
- [x] 手动刷新与定时器不重复；手动恢复后轮询不丢。
- [x] 401/403/会话过期停止重试；无 `ops:site:view` 不发请求（含会话中撤销）。
- [x] 首次失败显示未知；旧快照保留并标注最后成功时间/陈旧；不误报业务网站离线。
- [x] 离页清理定时器；隐藏暂停、可见恢复；迟到响应不覆盖已卸载会话。
- [x] 假时钟/模拟传输测试覆盖以上场景；document visibilitychange 接线有独立测试。
- [x] 沿用 `getGbosMetrics`（GET /ops/sites/gbos），未新增第二套客户端/接口。
- [ ] 浏览器实测（真实切换标签页/卸载页面）：未验证，见下表。

## 改动文件

- `Web/frontend/src/application/services/metrics-polling.ts`（新增）：轮询状态机、退避、halt、可见性接线。
- `Web/frontend/src/application/hooks/useMetricsPolling.ts`（新增）：组件生命周期绑定，权限门控走 `checkPermi(['ops:site:view'])`。
- `Web/frontend/src/presentation/views/saas/Dashboard.vue`（修改）：移除内联 interval/clearInterval，接入 hook；状态标签与告警文案区分 采集受阻/数据陈旧/已停止读取，均注明业务网站独立运行。
- `Web/frontend/tests/metrics-polling.test.ts`（新增）：17 项测试。
- `tasks/records/TASK-037.md`（新增）：本记录。

## 验证结果

| 检查/命令 | 实际结果 | 未验证范围或原因 |
| --- | --- | --- |
| `npx vitest run`（Web/frontend） | 4 个文件 41 项通过（新增 17 项：复现1、控制器9、派生状态3、退避/分类2、可见性接线2；既有 24 项不受影响） | node 环境假时钟/模拟传输，非真实网络 |
| `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 49 项既有错误，与改前基线（同机同命令抓取）`fc` 逐字节一致；新增文件无报错 | 49 项历史错误未修复（按任务约束不顺带处理） |
| `npm run build:prod` | 成功（22.5s） | 构建通过不代表登录/租户权限通过 |
| `npx eslint` / `npx prettier --check`（4 个改动文件） | 通过（格式已按 prettier 修正） | 未跑全仓库 lint（历史文件不在本任务范围） |
| `git diff --check` | 通过 | — |
| 浏览器状态检查（真实标签页隐藏/可见、页面卸载） | 未验证 | 需 5173/8080 全套运行环境与真实登录/权限 fixture；本任务未启动后端。逻辑层已由 visibilitychange 接线测试与控制器暂停/恢复/卸载测试覆盖 |

## 阻塞与解除条件

无。浏览器实测项待具备运行环境后补充，不阻塞代码审查。

## 下一步与交接

PR 至 dev 附本记录与验证证据，交 Codex 审查；合并后由协调者按惯例归档至 `tasks/completed/`。后续独立任务：真实指标接入流量工作空间（第二轮 B 方向）不在本任务范围。

## Codex集成审查补充（2026-10-24 / TASK-038）

原head eb27718的3项新增回归用例均失败：业务403未识别、请求途中撤回权限仍接纳响应、账号切换无主动失效入口。现有HTTP客户端保留业务403错误码（继续沿用原有提示）；轮询识别HTTP/业务401和403，权限/身份变化清空快照、停止轮询并拒绝迟到结果。hook增加每秒展示时钟，挂起请求期间也按20秒阈值显示陈旧，卸载清理时钟与可见性监听。

修复后44项单元测试通过（新增3项回归）；Chrome真实Vue页面使用合成身份/HTTP响应，验证HTTP200业务403停止、503自动恢复、挂起请求变陈旧、权限撤回清空和迟到响应丢弃。生产构建通过；vue-tsc仍有49项既有错误，与原基线一致，无新增；相关ESLint/Prettier通过。真实采集器/真实授权账号和生产环境未验证。完整合并后结果见TASK-038，不把本轮通过描述为全项目类型检查全绿。

新增范围：infrastructure/http/request.ts仅保留业务403结构化错误码，不引入第二套HTTP客户端，不改后端/数据库/Canvas模型。

## 归档

Codex已审查修复并验证实际dev/e7921af；完整结果见[合并验收](../../docs/reviews/TASK-038.md)。本记录保留原开发过程；归档副本见[已完成任务](../completed/TASK-037.md)。下一轮全项目门禁尚未通过。
