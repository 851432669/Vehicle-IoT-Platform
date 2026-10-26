# TASK-039：49项历史类型错误修复与dev集成

- 日期：2026-10-26（Asia/Shanghai）。负责人：Codex协调者。
- Issue：[#11](https://github.com/851432669/Vehicle-IoT-Platform/issues/11)。
- 分支：codex/TASK-039-typecheck-repair，从origin/dev / 1188e88建立；[PR #12](https://github.com/851432669/Vehicle-IoT-Platform/pull/12)。
- 状态：已完成；PR #12 / dev-r0006已合入并复验，实际提交e88e6db，最终回执见文末。
- 用户授权：修完49项历史类型错误，验证后更新dev版本并添加日志；不发布master。

## 基线与修复

2026-10-26再次核对本地/远程dev一致，49项基线见[原诊断](../../docs/reviews/typecheck-baseline-038.md)。本次保持tsconfig、依赖锁及服务端API不变，未删除旧模块、未添加空组件或类型检查旁路。

| 范围 | 具体修复 |
| --- | --- |
| Vue导入 | UserSelect/index.vue、Process组件及TopBar/index.vue显式导入现存实现；补齐TopBar内部SidebarItem.vue路径 |
| 字典/文件 | 字典DTO允许后端已有default/空样式；FileUpload单个对象直接回显，不拿对象请求OSS ID |
| 导航/主题 | Settings直接监听navType ref；修正SVG空class属性；Logo读取已有useDarkKey主题；TopBar保留RouteRecordRaw类型并用Math.floor计算可见菜单数 |
| 路由 | 标签导航保留path/query/hash；closeOpenPage接收明确导航目标；流程路由disabled使用合法字符串查询值 |
| 日期/角色 | 按value-format定义字符串日期区间；角色展开复选框使用其布尔模型值 |
| 工作流 | 补齐任务初始业务字段；分类树使用实际CategoryTreeVO.label过滤；Tab事件使用TabsPaneContext；批量删除明确区分行/选择ID；申请人查询ID规范为字符串，保留大整数标识；默认分类不生成undefined文本；扩展字段autoPass明确对象结构 |

申请人类型归一符合现有后端List<String>/List<Long>查询接收规则；未新增生产模型、权限种类、采集协议或数据库。关联已有REQ-018/024及原管理/工作流行为，无新增架构决策。

## 候选代码验收

| 检查 | 命令/范围 | 结果 |
| --- | --- | --- |
| 总台类型 | Web/frontend：node node_modules/vue-tsc/bin/vue-tsc.js --noEmit | **0错误**，原49项清零；TopBar补为TS后相关类型同样通过 |
| G-BOS类型 | Web/G-BOS/frontend：npm run typecheck | 0错误 |
| 总台单测 | vitest run --maxWorkers=1 | 44项通过 |
| G-BOS单测 | npm test -- --maxWorkers=1 | 31项通过，既有auth-live 1项跳过 |
| 生产构建 | 两站npm run build:prod | 均通过 |
| 静态/格式 | 总台本轮改动文件ESLint、Prettier；新QA脚本语法 | 通过 |
| 旧组件Chrome回归 | scripts/qa/typecheck-regression.cjs + tests/browser/legacy-harness.js | 29项通过，0运行时错误 |
| 两站Chrome回归 | scripts/qa/platform-review.cjs | 20项通过，0运行时错误 |
| 流量大屏原回归 | TASK-030脚本使用隔离5183端口 | 独立复跑36项通过，0运行时错误；首轮offline像素静止断言失败，保留首轮日志，未改生产Canvas或放宽断言 |

新增29项检查涵盖真实旧组件导入、文件对象回显、字典样式、菜单切换/主题、分类筛选、Tab、批量删除、申请人ID、默认分类、路由标志及8个日期筛选页面。所有HTTP均被合成fixture拦截，包含DELETE测试；不写本地业务数据库、不触发旧n8n分析/发送。测试helper只位于tests/browser，不注册产品路由、不进入生产入口。

原大屏像素断言存在时序敏感，后续应固化可复现脚本与绘制完成条件，不能把一次复跑描述为该隐患已消除。单元测试使用单worker控制资源竞争，未提高超时或跳过失败断言。本机原始日志在忽略的.local/typecheck-039，远程文档仅保存合成结果与脱敏摘要。

## 合并与边界

本PR核对最新head及远程dev后squash合入，创建dev-r0006附注标签；合并后重跑测试/类型与浏览器检查，实际结果另补回执。master与正式VERSION=0.1.0保持不变，本轮只更新开发集成编号和CHANGELOG。

未验证：既有在线auth-live（依赖隔离后端且会写测试人员档案）、真实后端账号/租户完整安全审计、生产部署、实车/生产采集器、B电脑环境及未修改后端的Maven全量测试。因此结论限定于本轮前端离线类型/测试/构建/合成浏览器门禁，不是生产验收。

TASK-038的类型阻塞由本次解除；按用户前序要求，实际合并后门禁通过再规划A/B下一轮，不在待验证时启动新功能。

## 2026-10-26最终集成回执

PR #12已按head 359c53d536256859dea579a983a0d555e7687ee1校验后squash合入dev，实际提交e88e6dbe5dd9598ba991e469cd226258dd43f253；dev-r0006附注标签已推送。实际合入树与候选在Web/frontend、Web/G-BOS/frontend及原QA脚本完全一致；两站构建复用该同一应用树的通过结果。

合并后重跑：总台vue-tsc与G-BOS typecheck均0错误，总台44项/G-BOS31项单测通过，既有auth-live 1项跳过；旧组件29项、平台20项浏览器通过。旧大屏脚本首轮出现未加载iframe的undefined访问，已改FrameLocator等待；像素检查补充fonts.ready与两次requestAnimationFrame绘制就绪，保留全部原功能/像素断言。就绪修正版36项连续两次通过，0运行时错误，并固化为scripts/qa/observatory-alerts.cjs；不是提高超时、减少断言或修改生产Canvas来隐藏失败。合计85项独立浏览器检查通过。复跑方法见[QA说明](../../docs/qa-platform.md)。

本次前端离线门禁已解除，TASK-038后续规划完成：A领取TASK-040 / Issue #13（历史回放时间筛选），B领取TASK-041 / Issue #14（真实汇总指标契约设计，仅候选文档）；均待开始，从最新origin/dev建新短任务分支。没有替A/B创建工作分支或启动业务开发。下一任务从TASK-042编号。

最终验收/脚本/分工通过协调者独立PR回填，开发集成dev-r0007；该回填不修改应用源码。master仍68b0227，VERSION仍0.1.0，未创建正式发布。在线认证、真实后端授权/租户安全、实车/生产采集/部署、B电脑环境及Maven全量仍未验证。
