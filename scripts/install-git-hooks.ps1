# 安装本地分支保护钩子（TASK-032 / ADR-016）。
# 将 git hooks 目录指向仓库内 scripts/hooks；每台机器（台式机/笔记本）克隆后各执行一次。
# 效果：直推 master 一律拒绝；直推 dev 需要 ALLOW_DEV_PUSH=1 显式确认。
$repoRoot = Split-Path -Parent $PSScriptRoot
git -C $repoRoot config core.hooksPath scripts/hooks
if ($LASTEXITCODE -ne 0) {
  Write-Error "git config 失败，请确认已安装 Git 且在仓库内运行。"
  exit 1
}
Write-Host "已安装 pre-push 钩子：core.hooksPath=scripts/hooks"
Write-Host "直推 master 将被拒绝；直推 dev 需要 ALLOW_DEV_PUSH=1。详见 docs/git-workflow.md。"
