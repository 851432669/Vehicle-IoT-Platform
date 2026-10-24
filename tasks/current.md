# 当前开发任务

最后更新：2026-10-24

- 状态：待分配。
- 最近完成：[TASK-034：发布与ZCode短任务分支](completed/TASK-034.md)，[Issue #1](https://github.com/851432669/Vehicle-IoT-Platform/issues/1)：PR #2已集成dev，dev-r0001已创建；PR #3已发布master，版本v0.1.0及GitHub Release已创建。dev-r0002用于本轮发布事实回填，不改变正式软件版本。
- 最近完成：[TASK-033：devA/devB与指定协调者](completed/TASK-033.md)（ADR-017）：开发agent在分配分支提交/推送并提PR；当前对话Codex审查通过后可合dev，发布指令触发时仅由协调者合dev→master。34项离线钩子/安装器检查通过，本机devA/devB已初始化，协调者钩子已安装；本轮规则未提交/推送，远程分支、笔记本安装及服务端身份隔离未验证。
- 旧方案：[TASK-032：任务短分支约定](completed/TASK-032.md)已被ADR-017替代；直推dev例外和ALLOW_DEV_PUSH不再适用。开发机安装时须指定developer与devA/devB，详见[当前规则](../docs/git-workflow.md)。
- 最近完成：[TASK-031：局域网网页访问](completed/TASK-031.md)，两站前端-Lan、按访问主机跳转业务站；10.1.10.11:5173/5174及两站验证码代理已宿主自检。另一笔记本实际访问/登录待人工验证，[命令与排障](../docs/lan-access.md)。
- 最近完成：[TASK-030：异常粒子与告警视觉](completed/TASK-030.md)，REQ-031追加验收：红色彗星/ATTENTION、琥珀高峰/高延迟、断流及恢复，已读不清除异常，筛选与两页状态同步。
- TASK-030验证：24项测试、36项浏览器检查、最终生产构建和文档检查通过，类型检查49项既有错误无新增。真实采集/登录/后端授权完整回归未验证；这些历史成果已在此前提交/推送，本轮未重跑。
- 最近提交：[TASK-029：本地版本提交](completed/TASK-029.md)，5b4046b在dev保存TASK-027/028成果，不推送远程。
- 最近功能：[TASK-028：地球星环与流量主页](completed/TASK-028.md)，REQ-031 / ADR-015；[当前页面、模型与边界](../docs/traffic-operations.md)。
- 当前：5173/index为保留原飞轮动效的流量主页，/traffic/globe为地球星环子页。服务器/地区/历史/P95全部模拟，站点/场景/窗口/暂停状态共用。/metrics保留真实累计指标及管理入口，/traffic/original与/concept保留参考。
- 验证：17项测试、71项浏览器检查和Canvas不可用降级、生产构建通过；49项历史类型错误与TASK-027基线一致。真实采集、真实登录/后端授权和多租户完整回归未验证；本轮未改后端或5174。
- 前次归档：[TASK-027原版浏览器效果](completed/TASK-027.md)。
- 分支：master稳定/发布、dev集成；每任务从最新origin/dev新建dev-a/...或dev-b/...。A/B均为ZCode，固定devA/devB已被ADR-018替代；[规则](../docs/git-workflow.md)、[工作区交接](../docs/zcode-worktrees.md)。
- 授权：ZCode可为分配任务提交/推送自身任务分支并提PR；Codex审查通过可合dev；正式版本/日志由Codex维护，发布master以用户批准说明和发布指令触发。本轮发布已获授权，未绕过钩子或直推受控分支。
- 当前功能：[TASK-023](completed/TASK-023.md)威驰腾官网交互/六类图片；[公开官网契约](../Web/G-BOS/api/contracts/public-website.md)。
- 后续可按用户反馈调整视觉/交互；真实主机/地区/历史采集协议、权限和存储需要单独确认，不把模拟展示模型直接用作生产API。
- 后续方向：实车型号参数/素材、乘用车、技术服务/下载、多语言/联系/内容后台、实车/AI/报告。
- 持续调研：[TASK-012](research/TASK-012.md)，外部站点保持只读。
- 后续新任务从TASK-035递增，由Codex分配Issue/TASK及执行方。A工作区为.local/worktrees/zcode-a，detached等待实际任务；B电脑安装和两机实际协作尚未验证，不预先堆积任务分支。
