# TASK-041：ZCode B下一轮任务

- 状态：待开始。
- 分配日期：2026-10-26（Asia/Shanghai）。
- Issue：[#14](https://github.com/851432669/Vehicle-IoT-Platform/issues/14)；分支：dev-b/docs/14-traffic-metrics-contract。
- 基线：TASK-039合并后e88e6db已通过前端离线门禁；开工时以最新origin/dev（含本次分配记录）为准。

TASK-041 / ZCode B：真实汇总流量指标接入方案与白名单消息契约（文档设计）

TASK-039解除前端离线门禁后分配；任务待开始。本轮仅形成可审查候选契约，不直接改Canvas、实现新协议或把架构候选标为已接受。A同时改G-BOS回放，B不改该站业务代码。

从最新origin/dev新建dev-b/docs/14-traffic-metrics-contract；使用B自己的克隆/worktree、developer/b。先读ADR-012/015/018、docs/traffic-operations.md、现有getGbosMetrics/轮询和TrafficWorkspace沙箱消息代码，以实际字段为依据。

交付docs/traffic-metrics-contract.md及tasks/records/TASK-041.md：列出GET /ops/sites/gbos实际字段、真实累计/可推导速率/仍模拟三类；合成示例，不调用或复制客户数据。首次采样、旧值/陈旧、重复/乱序样本、计数器归零/进程重启、异常间隔的处理必须明确，不拿累计值冒充瞬时QPS；P95/地区/主机/历史采集仍待确认，不编造来源。

设计候选父窗口→opaque iframe最小汇总DTO、白名单/版本/长度及来源校验、真实/模拟来源标签、失效/恢复和向后兼容。权限沿用ops:site:view和现有HTTP客户端，401/403撤权停止并清除真实快照；iframe不持Token/数据库/业务凭据、不直接请求G-BOS，保持scripts-only边界。任何协议/架构变化都只能写为待确认，提交影响和待决问题供Codex/用户审查。

验收：字段能逐项定位现有API/类型/消息代码；明确单位/时间/采样语义与不可推导项；给出消息拒收和重启/撤权等后续测试矩阵、实施步骤与验收条件；文档链接/编号正确，不改已接受ADR、共享进度/版本、后端/数据库/生产采集，不开启n8n分析/发送。文档PR到dev交Codex审查，通过后才分配实现任务；不自合/直推dev/master。


提交前记录实际命令、结果、改动文件及未验证范围；开发者仅更新自己的tasks/records记录，由协调者维护共享进度和版本。
