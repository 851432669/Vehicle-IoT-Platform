# Vehicle-IoT-Platform

企业级车联网管理平台，目前已有独立指标总台和G-BOS模拟业务版。

产品定位已确认：面向多家企业的 SaaS。首期先做基础平台，采用 RuoYi-Vue-Plus，复用租户、登录和权限；后续阶段按路线图推进。

## 当前实际状态
最终验收（2026-10-26）：PR #12 / dev-r0006已修复49项历史类型错误，合并后两站类型0错误、75项单测通过（在线用例1项跳过）、85项合成浏览器检查通过；两站构建通过。dev-r0007回填日志、固化测试及A/B下一轮分工，未修改应用源码。[当前状态](tasks/current.md)、[验收证据](docs/reviews/TASK-039.md)。正式版本仍0.1.0，master未发布。

最新TASK-039（2026-10-26）：总台49项历史类型错误已清理，候选两站类型检查0错误、单元测试75项通过/1项在线用例跳过，两站构建通过；旧组件/平台/流量大屏共85项浏览器独立复跑通过。开发集成版本dev-r0006待PR合入，正式版本0.1.0不变。[修复、首轮时序失败与验证边界](docs/reviews/TASK-039.md)。

最新TASK-038：A/B车辆总览与指标恢复已合dev（dev-r0003/0004）；合并后75项单元测试通过、1项在线用例跳过、56项浏览器检查通过，两站构建通过。总台仍有49项历史类型错误，全项目门禁未通过，下一轮任务暂不分配。[审查与验证](docs/reviews/TASK-038.md)、[复跑方法](docs/qa-platform.md)。本轮未发布master。

协作规则TASK-034 / ADR-018：A/B均为ZCode，每任务从origin/dev新建dev-a/...或dev-b/...分支，同机与Codex使用不同worktree。Codex审查PR并维护dev-rNNNN集成标签、VERSION及CHANGELOG；正式发布按用户指令执行。[分支与工作区](docs/git-workflow.md)、[版本说明](CHANGELOG.md)。0.1.0为模拟平台首个代码基线，不代表生产上线。

最新TASK-030：流量座舱支持异常红色彗星、节点ATTENTION、地球警戒环、高峰/高延迟琥珀提示、采样中断灰化与绿色恢复过渡。顶部场景可切换体验；已读不解除异常，站点筛选和两页切换保持正确状态。全部为模拟规则，详见[异常视觉与边界](docs/traffic-operations.md)。

最新TASK-028：[5173流量主页](http://127.0.0.1:5173/index)采用飞轮/光纤座舱并替换Agent语义，[地球星环](http://127.0.0.1:5173/traffic/globe)为子页，主机/地区/历史/P95先模拟。两页共用站点/场景/窗口/暂停状态；底部运维事件、吞吐、响应质量、站点与服务器性能。17项测试、71项浏览器检查和生产构建通过，既有49项类型错误无新增；[使用与边界](docs/traffic-operations.md)。原真实指标/metrics与原版参考/traffic/original保留。

最新TASK-027：5173新增[AgentCockpit原版预览](http://127.0.0.1:5173/traffic)，工作台“流量监控”进入。直接复用MIT原版Canvas飞轮/光纤/数据彗星与五面板，保留黑绿/浅色和视觉控制；全部模拟，不监听本机AI/文件或业务数据。概念稿保留/traffic/concept；[构建与边界](docs/traffic-observatory.md)。地球星环版待TASK-028。

最新TASK-023：按用户要求联网收集威驰腾六类官方产品参考图，5174官网首轮补齐产品图文菜单、精选轮播、[车型目录/独立详情](http://127.0.0.1:5174/vehicles)、公开搜索和滚动入场；仅公开目录，不查内部车队。图片/规格边界见[官网契约](Web/G-BOS/api/contracts/public-website.md)。类型/构建、20项前端测试及70项浏览器检查通过，乘用车型/具体参数与支持中心后续完善。

最新TASK-021：G-BOS统一简体中文文案及字体优先级，企业介绍更换三套本地原创场景背景；类型、构建及28项浏览器检查通过。[界面说明](docs/ui-rollout.md)。

最新TASK-019：正式采用5173企业简洁风、5174柔和界面风；[SaaS介绍](http://127.0.0.1:5173/)与[企业介绍](http://127.0.0.1:5174/)新增同配色视差页面，5174参考用户指定威馳騰官网。真实认证、22项G-BOS路由和独立指标边界已回归；[使用与验证](docs/ui-rollout.md)。候选画廊保留；总台类型仍有相同49项旧错误，两站生产构建通过。

最新TASK-020：用户保留03极光玻璃舱，新增06视差滚动、07企业简洁风、08柔和界面风；[两站UI样例](Web/design-preview/README.md)默认四套16屏比较，历史八套32屏可查看。[本地选择入口](http://127.0.0.1:5175)。正式界面待选定方向后由TASK-019落实。

最新TASK-017：[G-BOS工作流入口](http://127.0.0.1:5174/workspace/n8n)已接入本机旧n8n/VCU上传链，支持连接检查、ZIP批次上传及本账号回执，旧四服务已恢复。正式模型/邮件执行仍关闭，普通企业账号不能调用共享旧链；[契约](Web/G-BOS/api/contracts/n8n.md)。总台不参与业务登录或上传。

最新（TASK-016 / ADR-013）：[5173总台](http://127.0.0.1:5173)与[5174 G-BOS](http://127.0.0.1:5174)独立运行；总台只监控汇总流量。G-BOS已提供七组21项功能的模拟业务流程：地图/轨迹、运营管理、四项CSV报表、车辆/终端/人员维护、四类整车参数和真实本地用户/角色/组织管理。合成数据持久化并按租户隔离，界面标为模拟；实车接入、规则检测、AI和报告发送仍待完成。使用方法见[G-BOS运行与功能说明](Web/G-BOS/README.md)，API见[模拟契约](Web/G-BOS/api/contracts/simulation.md)。

独立 [G-BOS运行入口](Web/G-BOS/README.md)、[接口记录](Web/G-BOS/api/README.md)。TASK-013建立独立认证/数据库基础，其整套界面复用方案被用户否定；TASK-014已重建新前端并将5173明确为指标总台。TASK-016已实现合成车辆/遥测和CSV统计；真实设备、AI/报告发送及浏览器视觉验收仍待补齐。

原Web/backend与Web/frontend使用RuoYi5.6.2底座，此前完成MVC/五层、JDK21构建和本地运行验证；TASK-010清理上游产品跳转及未接入后台菜单，前端构建、37项真实基础/中文/租户/路由检查通过。原源码与凭据保持独立；旧站进程是否运行以实时检查为准。TASK-024已建立main首次本地提交，上传状态见下文。

旧 n8n 车辆批次链沿用临时适配。TASK-017恢复四个正式服务并在G-BOS显式启用管理员/绑定租户接入，健康和合成ZIP上传已联调；正式执行默认关闭，未提交分析/邮件，详见接入说明。

## 快速导航
| 文件 | 用途 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Codex 开发与文档维护规则 |
| [系统架构](docs/architecture.md) | 技术规划、实际实现和待确认项 |
| [总台与SaaS站点结构](docs/saas-structure.md) | 已确认自有G-BOS独立业务入口与总台边界，身份/部署方案待确认 |
| [自有G-BOS平台规划](docs/research/gbos/platform-plan.md) | Traccar、ThingsBoard、Fleetbase学习分工与业务模块规划 |
| [G-BOS只读调研](docs/research/gbos/README.md) | 当前网页证据、脱敏API记录模板与自有平台规划（进行中） |
| [长期需求](docs/requirements.md) | 功能范围与需求验收 |
| [产品路线图](docs/roadmap.md) | 五阶段计划、首期范围差异与设计输入 |
| [规划来源](docs/planning-source.md) | 附件建议与已确认事项的边界 |
| [决策记录](docs/decisions.md) | 重要选择及其依据 |
| [开发进度](docs/progress.md) | 当前阶段、阻塞和下一步 |
| [本地环境核查](docs/environment.md) | IDEA、JDK、构建与基础工具的实际状态 |
| [开发入口](docs/development.md) | IDEA 导入、构建命令与运行准备 |
| [本地平台运行](docs/local-platform.md) | 登录信息位置、依赖、IDEA启动/停止、中文修复与36项验证范围 |
| [Web 平台入口](Web/README.md) | 网页工程位置与两端规则 |
| [两站UI候选](docs/ui-directions.md) | 五种布局/视觉方向与待确认选择 |
| [Web 分层架构](docs/web-architecture.md) | 后端 MVC、前端五层及实际依赖边界 |
| [旧 n8n 临时接入](docs/integrations/n8n.md) | 原工作流协议、配置、权限与联调边界 |
| [上游来源](THIRD_PARTY_NOTICES.md) | 固定版本、来源提交与许可证 |
| [接口规范](docs/api.md) | API 契约和待确认规范 |
| [当前任务](tasks/current.md) | 本次工作、状态和验收条件 |
| [任务模板](docs/templates/task.md) | 新任务统一格式 |
| [进度模板](docs/templates/progress-entry.md) | 每次工作记录格式 |
| [决策模板](docs/templates/decision.md) | ADR 统一格式 |
| [任务归档](tasks/completed/README.md) | 历史任务保存方式 |

## 目录
```text
Vehicle-IoT-Platform/
├── AGENTS.md
├── README.md
├── docs/
│   ├── architecture.md
│   ├── requirements.md
│   ├── decisions.md
│   ├── progress.md
│   ├── api.md
│   └── templates/
├── tasks/
│   ├── current.md
│   └── completed/
├── Web/
│   ├── backend/       # RuoYi 5.6.2，REST MVC + Service/Mapper
│   ├── frontend/      # 原有Vue / TypeScript底座
│   └── G-BOS/         # 独立backend/frontend/api/scripts，ADR-011
├── scripts/           # 本机环境与初始化辅助脚本
├── Software_Android/  # 原有空目录
├── Software_ios/      # 原有空目录
└── Software_win64/    # 原有空目录
```
Web/ 是实际网页工程目录；三个原有客户端目录仍为空。Git 不跟踪空目录。

## ChatGPT 与 Codex 协作方式
1. 在 ChatGPT 中讨论需求或方案，将结论整理成需求更新、待确认决策或任务内容。
2. 使用任务模板填写 tasks/current.md，包含目标、范围、依赖和可检查的验收条件。
3. 让 Codex 阅读 AGENTS.md、开发进度和当前任务，并检查代码后执行。
4. Codex 完成或被阻塞时更新任务状态、进度与验证结果；关键技术选择按决策模板记录。
5. 人工审阅文件差异；明确授权后再提交、推送。ChatGPT 通过已授权的 GitHub 连接读取同一分支文档，或接收这些文档内容。

仓库文档不会自动出现在所有聊天中，AGENTS.md 也不会自动让 ChatGPT 读取 GitHub。协作时明确仓库、分支和任务编号，并核实文档版本。

可直接交给 Codex 的工作指令：
> 请阅读 AGENTS.md、docs/progress.md 和 tasks/current.md，检查 Git 状态与相关实现，执行当前任务。未知事项标记待确认，结束时更新进度和任务状态。未经授权不提交或推送。

## GitHub 连接状态
- 已识别的 GitHub 账号：851432669。
- 用户要求创建名称：Vehicle-IoT-Platform。
- 远程仓库：[851432669/Vehicle-IoT-Platform](https://github.com/851432669/Vehicle-IoT-Platform)，已创建私有仓库并同步代码。
- 本地 origin：https://github.com/851432669/Vehicle-IoT-Platform.git；git ls-remote origin 已成功验证连接。
- 首次本地基线：3edf56f（2026-10-20），保存两站工程与文档，后续历史完整保留。
- 当前分支：稳定/发布与GitHub默认为[master](https://github.com/851432669/Vehicle-IoT-Platform/tree/master)，日常开发与进度文档读取[dev](https://github.com/851432669/Vehicle-IoT-Platform/tree/dev)。本地默认dev，发布经确认从dev合入master，详见[分支约定](docs/git-workflow.md)。

## 运行与测试
基础框架已初始化并在本地运行；独立项目库/Redis、随机运行密钥已准备，登录/权限及双租户用户/缓存检查通过。运行方法及验证边界见 [本地平台运行](docs/local-platform.md)。车辆业务、文件及浏览器交互未验证。

2026-10-13 全局 JDK 21、36 个模块 clean install 和 IDEA 导入通过；前后端已启动，阶段验证结果见开发进度与任务归档。

## 首次发布文档
本次没有提交、暂存或推送。人工审阅本地文件后，可手动执行以下命令；这些命令尚未执行。
```powershell
git status
git add AGENTS.md README.md THIRD_PARTY_NOTICES.md .gitignore docs tasks scripts Web
git diff --cached
git commit -m "docs: establish AI collaboration workflow"
git push -u origin main
```
如需 Codex 执行首次发布，另行明确授权提交和推送。之后可在 GitHub 中查看这些文档，并通过已授权的连接让 ChatGPT 读取；若连接仅授权选定仓库，需要把新仓库纳入连接的访问范围。
