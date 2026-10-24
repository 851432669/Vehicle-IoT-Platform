# 项目开发规则

## 项目定位
本项目是企业级车联网管理平台。技术规划方向为 Spring Boot、Vue 3 + TypeScript、MySQL、Redis、时序数据库、n8n 或自定义工作流，以及 RAG、Agent 和异常分析。客户端规划包括 Web、桌面端和移动端。

产品定位已确认：面向多家企业的 SaaS（ADR-002）。涉及身份、车辆、数据、文件、实时订阅和 AI 的任务必须考虑租户权限边界；具体隔离技术仍以架构和决策文档中的确认结果为准。

以上是规划方向，尚未完成技术选型。具体选型、版本及实施状态以 docs/architecture.md 和 docs/decisions.md 为准，不得把规划描述为已实现。

## 工作开始前
1. 检查Git状态、分支、现有实现及适用的下级AGENTS.md；保留用户已有修改。先核对角色：本对话Codex为协调者，A/B开发者均为ZCode。每项任务从最新origin/dev新建dev-a/<类型>/<Issue号>-描述或dev-b/...分支；同机agent使用不同worktree，禁止共用协调者目录切分支/暂存。详见docs/git-workflow.md（ADR-018）。
2. 阅读 README.md、docs/progress.md 和 tasks/current.md；按任务需要阅读架构、需求、决策和 API 文档。
3. 核对当前任务目标、范围和验收条件。没有明确开发任务时，不自行启动业务功能开发。
4. 记录观察到的事实；未知信息标记为“待确认”，未运行的检查标记为“未验证”。聊天中的方案只有写入仓库并经确认后，才成为已确定的项目决策。

## 项目知识库
- docs/architecture.md：系统架构、技术选型与待确认项。
- docs/requirements.md：产品需求及验收条件。
- docs/decisions.md：关键技术决策及依据。
- docs/progress.md：实际进度、阻塞问题和下一步。
- docs/api.md：API 契约与错误处理规范。
- docs/web-architecture.md：Web/backend 的 MVC 和 Web/frontend 的五层结构。
- docs/development.md：当前开发路径、构建命令和运行准备。
- docs/roadmap.md：阶段计划及首期验收范围。
- docs/planning-source.md：附件规划来源、已确认事项与未验证建议。
- tasks/current.md：当前任务及验收清单。
- docs/templates/：任务、进度记录和决策记录模板。
- tasks/completed/：已完成任务归档。

## 开发规则
Web/backend和Web/frontend现为5173/8080指标总台；独立Web/G-BOS/backend与frontend为5174/8081车联网业务站（ADR-011/012）。两站各自后端/数据库/Redis/会话；5173仅接收5174白名单汇总流量，不持G-BOS业务登录或数据库凭据。5174必须使用全新产品界面，禁止复制总台/RuoYi布局、管理菜单或演示页面；可复用明确的认证/验证码逻辑。后端沿用Controller、Service、Mapper、Domain/BO/VO；前端app、presentation、application、infrastructure、shared五层，G-BOS各层使用gbos目录。修改两端同时遵守下级AGENTS，不将网页代码放回根目录backend/frontend。G-BOS自有接口和只读调研记录进入Web/G-BOS/api，未知参考接口保持待补齐。

1. 修改代码前检查实现和 Git 状态；不覆盖已有文档，不随意删除已有代码。
2. 不擅自修改已确认架构。提出重要变更时先记录候选方案、影响和待确认事项；确认后才实施。
3. 新功能明确需求编号、API、数据模型、权限和错误处理；未明确的事项不要编造。
4. 尽量复用现有模块；改动限于当前任务范围，不顺带修改无关业务代码。
5. 不将密钥、Token、密码或生产敏感数据写入代码、文档、日志或仓库；配置示例使用占位符。
6. master为稳定/发布、dev为集成；不建立或复用固定devA/devB。ZCode A/B已获授权为分配任务提交/推送自身dev-a/...或dev-b/...短任务分支并提PR到dev，每人最多一个待合并任务，不得直推dev/master或自行合并。当前对话Codex为用户指定协调者，审查最新head和验证说明通过后已获授权squash合dev；有重要问题或验证不足则退回。用户批准正式说明和发布后，仅协调者经dev→master PR使用merge commit发布。已推送分支不rebase、不强推。协调者维护VERSION、CHANGELOG.md、docs/releases和每次集成的dev-rNNNN附注标签，开发者不得修改这些版本文件或发布标签。正式版本修复patch、小功能minor，首次基线0.1.0已获本次发布指令授权。角色和hooksPath使用worktree配置隔离；同账号/本地钩子不是服务端身份认证，任何agent不得自授协调者角色或绕过钩子。
7. 创建远程仓库与提交代码是独立动作；创建空仓库不代表获准上传本地文件。

## 任务完成或中断时
1. 执行与修改相关的检查或测试，记录命令、结果和验证范围；无可运行工程时说明原因。
2. 更新实际进度、最后更新日期、阻塞和下一步；开发agent维护本任务独立记录及PR说明，由协调者汇总docs/progress.md，不把未完成或未验证事项勾选为完成。
3. 维护任务状态、验收清单、改动文件及验证结果；共享tasks/current.md由协调者汇总。被外部条件阻塞时保留任务并写明解除条件，不覆盖其他分支的任务事实。
4. 重要架构变化更新 docs/decisions.md，并同步 architecture.md；接口或需求变化同步对应文档。
5. 全部验收项满足后，将完整任务记录复制至 tasks/completed/<任务编号>.md，再将 tasks/current.md 设置为“待分配”或用户已指定的下一任务。
6. 汇报改动文件、验证结果和剩余问题。未运行的测试必须明确标为“未验证”。

## 文档协作约定
日期使用 YYYY-MM-DD，按 Asia/Shanghai 记录。任务编号使用 TASK-001，需求使用 REQ-001，决策使用 ADR-001，编号递增且不复用。

需求状态使用“规划 / 待确认 / 已确认 / 已实现”；任务状态使用“待开始 / 进行中 / 阻塞 / 已完成 / 待分配”；决策状态使用“待确认 / 已接受 / 已否决 / 已替代”。

GitHub 中经人工提交和推送的文档是跨会话共享来源。每次聊天应核对所读分支或版本；无法访问最新仓库时说明依据，不假定聊天会自动同步。文档与代码不符时明确记录差异并核实，不用猜测填补缺口。
