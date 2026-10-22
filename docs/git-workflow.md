# Git分支与协作

最后更新：2026-10-22。ADR-014 / TASK-026，用户确认使用master、dev分支。

| 分支 | 用途 | 约定 |
| --- | --- | --- |
| master | 稳定版本/发布基线，GitHub默认分支 | 日常不直接提交或推送；发布时经确认从dev审查合入 |
| dev | 日常开发、进度文档和功能集成 | 本地默认工作分支，提交/推送仍需用户明确授权 |

本次初始化从已同步的82b720f及本轮分支文档建立统一基线，master/dev初始指向同一提交，不表示模拟平台已经满足生产验收。此前main、codex/initial-platform作为历史名称记录；内容全部被新分支包含后清理旧分支，无强推、无提交历史重写。

工作开始先检查git status和分支，读取dev上的当前任务/进度；不要因为GitHub默认master就把旧稳定分支误作最新开发进度。只有用户要求隔离任务时才另建临时分支，不把临时分支设为长期开发主线。

常用检查与更新：

```powershell
git status
git switch dev
git pull --ff-only origin dev
```

存在本地改动或分叉时先核对，不能重置或覆盖用户工作。经过用户明确授权后，将本次相关文件提交并推送dev；不要自动暂存整个仓库，也不要强推。

发布采用dev → master的审查合并，需用户另行授权；可使用PR，但本次分支初始化不创建无内容差异的PR。本轮只建立分支与工作约定，没有配置GitHub强制保护规则、CI门禁或自动发布，也没有修改仓库可见性。

[master](https://github.com/851432669/Vehicle-IoT-Platform/tree/master)、[dev](https://github.com/851432669/Vehicle-IoT-Platform/tree/dev)。
