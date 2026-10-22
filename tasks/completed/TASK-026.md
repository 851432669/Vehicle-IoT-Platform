# TASK-026：规范master/dev分支

- 状态：已完成。
- 日期：2026-10-22（Asia/Shanghai）。
- 用户确认：明确要求按master/dev划分，纠正此前以临时分支作为默认/工作分支的安排。
- 决策：[ADR-014](../../docs/decisions.md)、[使用说明](../../docs/git-workflow.md)。

## 验收

- [x] 核对工作区干净、远程默认为codex/initial-platform、已有两个提交与本地main基线，确认不存在其他master/dev分支。
- [x] 从当前完整基线建立master和dev，提交本轮必要的分支规则/交接文档，应用代码不变。
- [x] 推送master/dev初始同一提交，设置GitHub默认master、本地工作dev及各自正确upstream。
- [x] 验证全部旧提交均已被master/dev包含后清理远程临时分支和本地旧分支；无强推、无提交历史重写。
- [x] 核对GitHub默认分支、远程SHA、本地跟踪与工作区干净；同步进度与当前任务。

本次修改AGENTS.md、README.md、docs/git-workflow.md、docs/decisions.md、docs/architecture.md、docs/progress.md、tasks/current.md及本归档。文档链接/编号和git diff --check通过；Git远程状态逐项核对。前后端构建/业务测试未运行（应用代码未改），未配置GitHub强制分支保护或CI门禁。

当前master是本次确认的代码基线，不表示模拟平台已生产验收。日常在dev，发布另行授权从dev审查合入master；后续提交/推送继续按用户明确授权执行。当前任务待分配，后续TASK-027。
