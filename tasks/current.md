# 当前开发任务

最后更新：2026-10-26（Asia/Shanghai）。

- 当前：TASK-039 / Codex协调者，状态：进行中（候选类型0错误，等待PR合入后复验）；[TASK-039记录](../docs/reviews/TASK-039.md)，[Issue #11](https://github.com/851432669/Vehicle-IoT-Platform/issues/11)。用户已授权修复49项历史类型错误、验证并通过PR更新dev集成版本及日志。修复范围为总台旧组件/路由/工作流类型，不发布master。
- 前序：TASK-038 / Codex协调者，状态：等待TASK-039解除全项目类型门禁；[完整审查与测试](../docs/reviews/TASK-038.md)。
- 已完成：A的TASK-036 / Issue #6 / PR #8 → dev-r0003 / 966c77b；B的TASK-037 / Issue #7 / PR #9 → dev-r0004 / e7921af。修复已回填原PR，按最新head校验后squash合dev。[A归档](completed/TASK-036.md)、[B归档](completed/TASK-037.md)。
- 合并后实际代码：dev/e7921af；总台44项单测通过，G-BOS31项通过/1项auth-live跳过；两站构建、G-BOS类型及相关格式/ESLint通过；20项本轮+36项原大屏浏览器检查通过。
- 阻塞：总台vue-tsc仍失败，49项历史错误与TASK-030诊断一致，无新增。[逐项清单](../docs/reviews/typecheck-baseline-038.md)。不能宣称全项目测试完全通过。
- 用户要求测试完全通过再分配下一轮，故A/B当前均待分配，不创建新Issue/任务分支，不继续在已合并任务分支叠加功能。解除条件：修复历史类型问题，重验两站类型/测试/构建及涉及浏览器功能全部通过，再规划与分配。
- 未验证：真实后端账号权限/完整租户安全、在线auth-live、实车/生产采集、部署与B电脑环境。后端未修改，Maven全量未重跑；无n8n分析/发送。
- TASK-035规划已保存，[原计划及候选](../docs/next-iteration.md)仅作历史/后续方向，不代表新任务授权或开工。
- master保持稳定发布基线，VERSION为0.1.0；本轮只集成dev，不发布master。当前记录维护通过[协调者PR #10](https://github.com/851432669/Vehicle-IoT-Platform/pull/10)，对应dev-r0005；同样不直推受控分支。
- 同机A必须使用.local/worktrees/zcode-a，不能与Codex共用工作目录/暂存区；B使用自己的克隆或worktree。[规则](../docs/git-workflow.md)、[交接](../docs/zcode-worktrees.md)。

## TASK-038验收

- [x] 获取A/B最新PR，检查范围、分支、权限及测试证据，隔离审查环境。
- [x] 复现6项回归失败，修复并推回原PR；检查敏感信息和最新head。
- [x] 按head校验合入dev，创建dev-r0003/0004附注标签；在实际合入提交复验。
- [x] 如实记录成功、失败、跳过和未验证项目，维护归档与版本说明。
- [ ] 全项目门禁通过：总台49项历史类型错误尚待修复；auth-live等在线范围明确未验证。
- [ ] 门禁通过后规划并分配下一轮A/B任务；当前不启动。

任务记录暂不移入completed，以保留阻塞与解除条件。后续任务编号从TASK-039递增，尚未分配。

## TASK-039候选验证（2026-10-26）

两站类型0错误；44+31项单测通过/1项auth-live跳过；两站构建、相关ESLint/格式通过；29+20+36项浏览器独立复跑通过，首轮大屏像素失败仍记时序敏感。dev-r0006待PR合入后创建；合并后复验通过再完成归档/安排下一轮。原TASK-038阻塞文字为历史基线，当前类型修复以TASK-039为准。
