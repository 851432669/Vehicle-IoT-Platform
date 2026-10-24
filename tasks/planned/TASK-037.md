# TASK-037：总台真实指标断流恢复与快照状态

- 状态：已完成（原任务范围验收，PR #9已合dev；全项目门禁另见TASK-038）。
- 日期：2026-10-24。
- 执行：ZCode B；审查/合并：Codex协调者。
- Issue：[#7](https://github.com/851432669/Vehicle-IoT-Platform/issues/7)。
- 分支：dev-b/fix/7-metrics-recovery；开工时从最新origin/dev创建。
- 需求：REQ-018/024增量；沿用GET /ops/sites/gbos及ops:site:view，不新增服务端契约。
- 工作目录：B电脑自己的克隆/worktree，developer/b，环境尚需该机验证。

## 代码依据与范围

Dashboard.vue的refresh()失败会clearInterval(timer)，手动成功未重建轮询；这是静态核对，运行复现未验证。先用测试确认，再提取可测试的轮询/生命周期状态，保证临时错误恢复、权限控制和旧快照标识。

只改Web/frontend/src/presentation/views/saas/Dashboard.vue、新application轮询服务/hook、专用测试及本任务记录；不改Web/G-BOS、后端、AgentCockpit和公开模拟预览，不把本任务说成真实数据已接入Canvas。

## 验收

- [x] 成功→可恢复失败→自动恢复可复现并修复；正常10秒轮询，失败退避有上限，手动刷新不丢失后续轮询/复制定时器，不重叠请求。
- [x] 无ops:site:view不请求接口；401/403按既有会话/权限逻辑处理并停止重试。
- [x] 首次失败显示未知，有旧值时显示最后成功时间/陈旧，不变成0，也不误报业务网站离线；展示陈旧阈值与生产SLA区分。
- [x] 隐藏暂停、可见恢复、卸载清理，迟到响应不覆盖已卸载或新会话状态。
- [x] 假时钟/模拟传输测试覆盖上述状态；补浏览器证据。总台相关测试和构建通过，vue-tsc与既有49项错误逐项比较无新增，不靠放宽检查消除报错。
- [x] 复用getGbosMetrics及原HTTP客户端，只有白名单汇总数据，不新增业务接口/采集内容。
- [x] PR到dev，附复现/修复/验证和未测范围；不修改VERSION/CHANGELOG/docs/releases或共享进度，不自合并。

实现、改动文件、验证结果：待ZCode实际开发填写。下一任务需本PR合并并重新分配。

## 2026-10-24集成结果

本文件保留最初任务范围；完整审查与合并后结果见[协调者记录](../../docs/reviews/TASK-038.md)。浏览器使用合成身份与响应，真实后端授权未验证；总台49项历史类型错误仍阻塞下一轮新功能分配。
