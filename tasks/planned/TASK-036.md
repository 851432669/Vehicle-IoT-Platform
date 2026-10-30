# TASK-036：G-BOS车辆详情总览

- 状态：已完成（原任务范围验收，PR #8已合dev；全项目门禁另见TASK-038）。
- 日期：2026-10-24。
- 执行：ZCode A；审查/合并：Codex协调者。
- Issue：[#6](https://github.com/851432669/Vehicle-IoT-Platform/issues/6)。
- 分支：dev-a/feat/6-vehicle-overview；实际开工时从最新origin/dev创建。
- 需求：REQ-025/026增量；现有模拟契约及ADR-013不变。
- 工作目录：.local/worktrees/zcode-a（独立worktree），角色developer/a；应用依赖仍需本目录实际准备。

## 目标与范围

将通用字段详情提升为只读车辆总览抽屉，管理车辆与监控车辆两入口复用。展示现有Simulation快照里该车档案、终端、业务人员、最新位置/速度/SOC、待确认报警与待处理机务摘要；严格按当前租户快照/精确车辆ID关联，字段/单位/时间沿用catalog。始终标记模拟，缺失/无权限/不存在显示空态。

不新增API或表，不修改后端、认证协议、总台、公开产品详情、n8n或发送能力；不改变原地图选择行为。API继续GET /gbos/simulation，权限沿用gbos:simulation:read，不触发写接口。

## 文件边界

允许：Web/G-BOS/frontend/src/presentation/gbos/FleetConsole.vue有限入口接线；新增presentation/gbos/vehicle组件、application/gbos/vehicle-overview.ts、专用测试及本任务记录。优先局部样式，不全局改版。

## 验收

- [x] 两入口共用车辆总览；原地图选择、其他资源通用详情和公开车型页面保持原行为。
- [x] 关联正确，异车记录不混入；缺失/空数据/车辆不可读、数据刷新与账号切换不会保留旧车辆或旧租户内容。
- [x] 只有模拟读权限即可查看；无权限不展示数据，详情不发业务写请求。
- [x] ESC关闭、焦点返回、键盘可用，桌面与390px不溢出；模拟及未知值标识明确。
- [x] 纯选择器测试、相关已有测试、G-BOS类型检查和构建通过，浏览器检查有证据；未运行项如实标记。
- [x] 提PR到dev，附Issue/需求/改动与测试说明；不修改协调者版本文件或共享进度，不自合并。

实现、改动文件、验证结果：待实际开发后填写。下一任务需本PR合并并由Codex重新分配。

## 2026-10-24集成结果

本文件保留最初任务范围；完整审查与合并后结果见[协调者记录](../../docs/reviews/TASK-038.md)。浏览器使用合成身份与响应，真实后端授权未验证；总台49项历史类型错误仍阻塞下一轮新功能分配。
