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

## 本地新增工作：G-BOS 2.0（进行中）
2026-10-28用户授权新建Web/G-BOS 2.0并对照详细设计重构，版本说明先确认后同步Git。独立[实施对照](../Web/G-BOS%202.0/docs/功能实施对照.csv)、[验证记录](../Web/G-BOS%202.0/docs/验证记录.md)。已完成首批工程及业务核心；整体尚未完成，不归档为完成。19项测试和完整应用打包通过；后续继续按功能编号实现持久化、查询、规则链、机务、报表、协议、媒体及客制化。此记录不占用未核对的正式TASK编号，不覆盖此前任务事实。当前未提交推送。

### G-BOS 2.0 前端增量（2026-10-28）
当前已编码API对应的视图与气泡按钮重绘完成；18项前端测试、类型/构建、31项Chrome合成检查通过。当前整体后端重构仍进行中；真实认证与后端HTTP联调待环境准备。[前端说明](../Web/G-BOS%202.0/frontend/README.md)。用户确认版本内容后才允许提交推送，本次未提交推送。

### 车辆台账增量（2026-10-28）
本地台账接口与视图闭环已补齐：详情、编辑、删除保护、筛选、导入导出；官网本轮不调整。24项后端、28项前端、40项Chrome检查及两端构建通过；真实环境联调仍待准备，整体74项平台重构继续进行。迁移/权限与剩余范围见[台账说明](../Web/G-BOS%202.0/docs/车辆台账实施说明.md)。未提交推送。

### 源码归档（2026-10-29）
用户明确要求先提交并推送当前3008前端克隆与G-BOS 2.0，[Issue #16](https://github.com/851432669/Vehicle-IoT-Platform/issues/16)。使用独立工作区和dev-b/chore/16-gbos-project-snapshot分支保存现状；不替代上述功能任务，不合并dev/master，不作正式发布。2026-10-28记录中的“未提交推送”为当时状态，实际归档提交以本分支历史为准。
