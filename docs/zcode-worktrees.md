# ZCode A/B工作目录与交接

日期：2026-10-24，TASK-034 / ADR-018。

| 执行方 | 工作目录 | 用法 |
| --- | --- | --- |
| Codex协调者 | D:/Work/Vehicle-IoT-Platform | 审查、集成与发布；ZCode不要在此目录并行开发 |
| A电脑ZCode | D:/Work/Vehicle-IoT-Platform/.local/worktrees/zcode-a | 在ZCode中打开此目录；初始detached等待实际Issue |
| B电脑ZCode | B电脑自己的仓库克隆或worktree | 安装-Agent b；每任务创建dev-b/... |

A的目录已由git worktree add建立，独立工作文件、索引和HEAD；对象库及分支引用与Codex共享，不是新的远程仓库。角色和钩子配置使用extensions.worktreeConfig以及git config --worktree保存，安装A开发角色不会覆盖Codex协调者。不能在同一目录启动两个会写文件的agent，也不能把同一分支同时检出到两个worktree。

在A的ZCode终端确认目录及角色：

```powershell
git rev-parse --show-toplevel
git config --worktree --get vehicleiot.role
git config --worktree --get vehicleiot.agent
# 应分别为A的工作目录、developer、a
```

收到实际分配Issue后，在A目录执行（示例号需替换）：

```powershell
git status
git fetch origin
git switch --no-track -c dev-a/fix/2-license-format origin/dev
./scripts/install-git-hooks.ps1 -Role developer -Agent a
# 实施、测试、提交本任务后：
git push -u origin dev-a/fix/2-license-format
```

然后创建该分支到dev的PR，说明改动、测试、未验证项和风险，交Codex审查。一个ZCode最多一个待合并任务；合并后下一任务重新从最新origin/dev开分支，不复用旧分支，也不维护VERSION/CHANGELOG/docs/releases或tag。

Git不会复制忽略的.local凭据、node_modules或target；目前只准备代码工作区，没有为A安装独立应用依赖或启动另一套服务。按[开发说明](development.md)准备自己的环境；不要同时占用5173/5174/8080/8081，或并行写同一开发库。数据库/Redis隔离与端口分配需要按实际任务协调，不复制生产密钥到仓库。

清理worktree前先确认任务已集成、目录干净且所需未跟踪文件已保留，再用git worktree remove；不要直接递归删除目录，不对有未提交工作使用force。
