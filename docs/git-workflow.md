# Git分支与协作

最后更新：2026-10-24。ADR-014 / TASK-026建立master、dev长期分支；ADR-016 / TASK-032补充任务分支与PR流程。

## 分支模型

```text
master ──●─────────────●───── 稳定/发布基线，仅PR合入
           \         /
dev    ──●──●──●──●──●────── 日常集成，仅PR合入
          │\  \  /
          │ ●──●●──●          feat/TASK-XXX-描述
          └────●──            fix/TASK-XXX-描述
```

| 分支 | 用途 | 约定 |
| --- | --- | --- |
| master | 稳定版本/发布基线，GitHub默认分支 | 不直接提交或推送；仅经dev→master的PR审查合入，需用户另行授权；发布打版本tag |
| dev | 日常开发、进度文档和功能集成 | 本地默认工作分支；功能/修复改动经任务分支PR合入 |
| feat/fix/docs/refactor/chore + TASK-XXX-描述 | 短命任务分支 | 从最新dev建立，一个任务一个分支，合并后删除 |
| hotfix/TASK-XXX-描述 | 线上紧急修复 | 从master建立，PR合回master后再合入dev；现阶段无生产部署，通常仍走dev |

任务分支按任务划分，不按机器或助手划分：台式机与笔记本可并行使用不同任务分支，同一任务分支也可推送后在另一台设备接力。长期分支只有master和dev，不建立其他长期分支；小型纯文档或单行修正可在用户授权后直接提交dev，不强制开分支。

## 工作流程
1. 开始任务：`git switch dev && git pull --ff-only origin dev`，从最新dev建立任务分支（如`feat/TASK-033-traffic-alerts`）。
2. 开发：小步提交；推送任务分支作为备份/接力，提交与推送仍需用户明确授权。
3. 收尾：`git fetch origin`后将最新dev合入或rebase任务分支；更新docs/progress.md、tasks/current.md前先同步dev。
4. PR：任务分支向dev发起PR；Codex作第一道审查（代码、任务文档一致性），最终审批与合并授权归用户。
5. 合入dev：使用squash merge，dev历史保持一任务一提交，提交信息沿用`feat:/fix:/docs:`前缀加任务编号；合并后删除任务分支。
6. 发布：dev→master走PR，用户授权后使用merge commit（不squash）保留发布时点完整历史并打tag。

## 共享文档冲突
docs/progress.md与tasks/current.md是单文件共享资源，两台设备并行时易冲突。任务收尾阶段才更新这两个文件，更新前先同步dev；任务详情尽量写入tasks/completed/TASK-XXX.md等按任务拆分的文件。发生冲突时人工取舍追加内容，不让助手自动合并进度记录。

## 保护与授权
- 2026-10-24实测：本私有仓库在GitHub免费计划下，分支保护与规则集API均返回403（需升级Pro或转公开仓库）；未购买，经用户确认改用本地钩子防护。日后升级Pro或转公开后，可再启用服务端保护（要求PR、禁force push/删除）并更新本节。
- 本地防护：`scripts/hooks/pre-push`经`git config core.hooksPath scripts/hooks`启用，每台机器执行一次`scripts/install-git-hooks.ps1`即可。效果：直推master一律拒绝，须走PR；直推dev需`ALLOW_DEV_PUSH=1`显式确认，常规改动走任务分支+PR。`--no-verify`可绕过，仅作知情人工兜底。
- 不强推、不改写已推送历史；AI助手不自动commit/push/merge，合并dev或发布master均需用户明确授权，与AGENTS.md一致。

## 历史基线
本次初始化从已同步的82b720f及本轮分支文档建立统一基线，master/dev初始指向同一提交，不表示模拟平台已经满足生产验收。此前main、codex/initial-platform作为历史名称记录；内容全部被新分支包含后清理旧分支，无强推、无提交历史重写。

工作开始先检查git status和分支，读取dev上的当前任务/进度；不要因为GitHub默认master就把旧稳定分支误作最新开发进度。存在本地改动或分叉时先核对，不能重置或覆盖用户工作。经过用户明确授权后，将本次相关文件提交并推送dev；不要自动暂存整个仓库，也不要强推。

常用检查与更新：

```powershell
git status
git switch dev
git pull --ff-only origin dev
```

[master](https://github.com/851432669/Vehicle-IoT-Platform/tree/master)、[dev](https://github.com/851432669/Vehicle-IoT-Platform/tree/dev)。
