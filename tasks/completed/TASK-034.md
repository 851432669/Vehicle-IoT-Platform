# TASK-034：当前项目发布master与ZCode协作循环

- 状态：已完成（当前代码基线发布、规则与本机工作区准备）。
- 日期：2026-10-24（Asia/Shanghai）。
- 用户授权：当前目录项目文件提交并推送master，写说明；A/B均为ZCode，任务从最新origin/dev建立dev-a/...、dev-b/...短分支，Codex维护开发/正式版本；同机A与Codex隔离工作目录。
- 来源：[Issue #1](https://github.com/851432669/Vehicle-IoT-Platform/issues/1)，ADR-018替代ADR-017；一并收录TASK-033未提交成果。

## 发布验收

- [x] 当前项目代码及文档已通过[PR #2](https://github.com/851432669/Vehicle-IoT-Platform/pull/2)集成dev；squash提交8c9f21d70df614fcb7cabec7daf259f738be6e0e，dev-r0001为附注标签。
- [x] [PR #3](https://github.com/851432669/Vehicle-IoT-Platform/pull/3)经预期head校验、merge commit发布master；发布提交e2042c917db340562b4bf37f39fee0b8be2edf75，与审查dev树一致。
- [x] 正式版本VERSION=0.1.0，[v0.1.0附注标签与GitHub Release](https://github.com/851432669/Vehicle-IoT-Platform/releases/tag/v0.1.0)已发布，说明包含功能、测试、未测项、Issue/PR、风险和下一步。
- [x] 敏感/忽略检查覆盖2305个索引文件，未发现21个已知运行敏感值及常见密钥标记；凭据、生成物、依赖和Vite备份未上传，无强推/钩子绕过。
- [x] A工作区实际创建于D:/Work/Vehicle-IoT-Platform/.local/worktrees/zcode-a；顶层目录、干净状态及developer/a与根目录coordinator配置独立，旧devA/devB无独立提交，已安全清理。
- [x] 56项离线协作检查通过，涵盖实际Git本地推送、分支命名、版本文件/标签限制、worktree角色隔离、已有hooksPath保护。GitHub未配置自动CI，不把本机检查冒称云端CI。
- [x] 规则/AGENTS/架构/ADR/版本说明、进度及交接同步；文档/编号、PowerShell语法及差异检查通过。

## 主要文件

AGENTS.md、docs/git-workflow.md、docs/architecture.md、docs/decisions.md；scripts/hooks/pre-push、install-git-hooks.ps1、test-git-hooks.py；VERSION、CHANGELOG.md、docs/releases/dev-r0001.md、dev-r0002.md、docs/zcode-worktrees.md；.gitattributes/.gitignore与进度/任务记录。

dev-r0002仅用于本任务发布后的事实回填；本轮说明通过后续PR同步dev与master，实际PR与合入提交由dev-r0002附注绑定，不移动首发v0.1.0标签或更改软件版本。

## 验证范围与未验证事项

本轮未改应用业务代码，不重跑完整应用构建/业务测试；TASK-030历史24项测试、36项浏览器检查和构建结果保留原日期，TASK-031历史LAN页面/验证码结果同样不冒称重测。49项既有类型错误、真实车辆接入、生产部署、跨设备业务和服务端GitHub agent身份隔离仍未验证。A工作区未安装独立node_modules/运行凭据或启动新服务；B电脑环境/钩子需该机实际安装验证。

不把共享账号与可修改本地配置当作强制身份认证。后续Issue/TASK由Codex分配，A/B各最多一个待合并任务，下一TASK-035；工作目录和启动准备见[交接](../../docs/zcode-worktrees.md)。
