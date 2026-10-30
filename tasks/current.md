# 当前开发任务

最后更新：2026-10-26（Asia/Shanghai）。状态：待开始（下一轮A/B已分配）。

- A：TASK-040 / [Issue #13](https://github.com/851432669/Vehicle-IoT-Platform/issues/13)，dev-a/feat/13-playback-time-window；[历史回放时间筛选与轨迹摘要验收](planned/TASK-040.md)。
- B：TASK-041 / [Issue #14](https://github.com/851432669/Vehicle-IoT-Platform/issues/14)，dev-b/docs/14-traffic-metrics-contract；[真实指标接入契约设计验收](planned/TASK-041.md)。B本轮只交候选文档，不改协议/生产采集/Canvas或把架构候选直接实施。
- 新任务均从最新origin/dev建立；A使用自己的.local/worktrees/zcode-a，B自己的克隆/worktree，不复用已合并TASK-036/037分支。没有替A/B开分支、改工作目录或启动功能开发。
- 已完成[TASK-039](completed/TASK-039.md)：49项历史类型错误清零；[PR #12](https://github.com/851432669/Vehicle-IoT-Platform/pull/12)合dev/e88e6db，dev-r0006标签已推送。原诊断保留为历史，不代表当前仍失败。
- 合并后前端离线门禁：两站类型0错误；总台44项/G-BOS31项单测通过，1项既有auth-live跳过；两站构建通过（候选/合入应用树一致）；29+20+36项浏览器检查通过。大屏测试补绘制/字体/iframe就绪后连续两轮36项通过，保留初始失败与修复证据。
- [TASK-038](completed/TASK-038.md)审查与后续分配已归档；[完整修复回执](../docs/reviews/TASK-039.md)、[复跑方法](../docs/qa-platform.md)。验收回填[PR #15](https://github.com/851432669/Vehicle-IoT-Platform/pull/15)，集成编号dev-r0007，不修改应用源码。
- 未验证：在线认证、真实后端账号/完整租户安全、实车/生产采集/部署、B电脑环境；未改后端，Maven全量未重跑。未执行n8n分析/发送。
- master仍稳定基线，正式VERSION为0.1.0；本轮仅dev开发集成，不发布master。[Git规则](../docs/git-workflow.md)。
- 后续新任务从TASK-042编号；A/B各最多一个待合并任务，未经审查不合dev。

- 2026-10-29：用户另行授权Codex协调者执行TASK-042（GBOS2审查整改1.0.0），见completed/TASK-042.md。A/B已分配的TASK-040/041保持原状态；后续新编号从TASK-043起。


- 2026-10-30：协调者TASK-043进行中，3008业务增量已实现并独立模拟联调，56后端测试/101 HTTP/58页巡检通过；完整外部接入和跨组织授权仍列待完成。记录tasks/planned/TASK-043.md，后续新任务编号从TASK-044起；不更改A/B TASK-040/041。

- 2026-10-30：用户批准TASK-044发布维护，当前准备G-BOS 2.0独立1.0.0模拟基线。审查与业务已合dev/a131c5b、dev-r0008；经dev→master PR及gbos2-v1.0.0发布，不更改根VERSION0.1.0或A/B任务。后续新编号从TASK-045起；TASK-043剩余能力不因发布而标完成。

- 2026-10-30：TASK-044正式发布已完成并归档completed/TASK-044.md；PR #20、master/22ebf39、gbos2-v1.0.0与GitHub Release三份资产核验完成。TASK-043仍进行中，剩余跨组织/媒体/地图/设备等能力未勾选；A/B TASK-040/041保持。
