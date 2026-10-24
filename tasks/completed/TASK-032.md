# TASK-032：任务分支与PR流程分支管理约定

- 创建日期：2026-10-24
- 最后更新：2026-10-24
- 状态：已完成
- 负责人：ZCode（GLM-5.3）
- 关联需求：无
- 关联决策：ADR-016（扩展ADR-014）

## 背景与目标
用户提出分支管理设想：master由Codex管理分支与合并，dev下台式机与另一笔记本各建A/B分支开发feat/fix，互不干扰后提PR，由Codex审查再合回dev。经讨论确认采用标准"master稳定 + dev集成 + 短命任务分支 + PR"模型：分支按任务而非机器划分，Codex作第一道审查，最终审批归用户。

## 范围与非目标
- 修改docs/git-workflow.md（重写为完整分支约定）、docs/decisions.md（新增ADR-016）、docs/progress.md、tasks/current.md及本归档。
- 不修改业务代码、AGENTS.md和GitHub仓库设置；不执行git提交/推送。

## 设计约束
- 与ADR-014既有master/dev长期分支约定兼容，不新建长期分支。
- 授权边界与AGENTS.md一致：AI不自动commit/push/merge。

## 实施内容
1. git-workflow.md重写为五部分：分支模型（含示意与分支表）、工作流程（六步）、共享文档冲突、保护与授权、历史基线（保留82b720f初始化历史）。
2. decisions.md新增ADR-016，记录任务分支命名、squash/merge策略、hotfix路径、审查分工与授权边界。
3. progress.md与tasks/current.md同步任务状态与下一编号。

## 验收条件
- [x] 分支约定覆盖任务分支命名、PR流程、squash/merge策略、hotfix路径与授权边界。
- [x] 明确按任务而非机器分支；Codex第一道审查、用户最终审批。
- [x] GitHub分支保护"尚未配置"状态如实记录，配置后回填。
- [x] 进度、任务、决策文档同步；历史记录未被覆盖。

## 改动文件
| 文件 | 目的 |
| --- | --- |
| docs/git-workflow.md | 重写为任务分支+PR流程约定 |
| docs/decisions.md | 新增ADR-016 |
| docs/progress.md | 当前阶段与最近开发记录新增TASK-032条目 |
| tasks/current.md | 更新最近完成与下一编号TASK-033 |
| tasks/completed/TASK-032.md | 本归档 |

## 验证结果
| 检查/命令 | 实际结果 | 未验证范围或原因 |
| --- | --- | --- |
| 文档内容与链接核对 | 约定内容与用户确认方案一致；相对链接指向同目录现有文件 | 未运行全仓Markdown链接自动检查（本轮无新增页面，改动文件间链接人工核对） |
| git status | 仅本次文档改动，无业务代码变化 | 未提交/推送，按授权约定另行处理 |

## 阻塞与解除条件
无。GitHub分支保护规则待用户在仓库Settings→Branches配置（要求PR合并、禁止force push与删除）后，回填git-workflow.md"保护与授权"一节。

## 下一步与交接
新开发任务按本约定从最新dev建立任务分支；dev上TASK-030/031未提交改动仍待用户审阅后授权提交。
