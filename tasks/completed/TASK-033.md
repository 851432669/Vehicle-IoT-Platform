# TASK-033：devA/devB开发与指定协调者审查合并

- 状态：已完成（本地规则、钩子与初始化范围）。
- 日期：2026-10-24（Asia/Shanghai）。
- 决策：ADR-017，替代ADR-016。
- 用户确认：master派生dev；A/B其他开发agent从dev建立devA/devB并可推送，合dev提PR，由当前对话Codex审查，无问题可合入；只有该协调者执行dev合master。
- 工作基线：dev / 9228391，与origin/dev一致。用户未跟踪的Web/frontend/vite.config.ts.bak保留。

## 验收

- [x] 明确协调者/开发agent职责及授权；同账号无法区分具体agent的技术限制明确记录，不冒称服务端权限已锁定。
- [x] AGENTS、workflow、architecture、decisions同步；固定复用devA/devB，两类PR均使用merge commit。取消旧直推dev例外及共享分支rebase；统一编号分配和进度汇总。
- [x] 协调者合dev授权以审查通过为条件；master仍以用户发布指令触发；校验PR最新head，新增提交重审，不能合并有重要问题/验证不足的PR。
- [x] 本地pre-push默认拒绝直推dev/master，developer仅允许自身分支，拒绝删除、非快进和移动已存在tag；旧ALLOW_DEV_PUSH例外失效。
- [x] 安装器区分developer/coordinator；保留不同hooksPath，不把可修改本地配置作为身份认证；Git hooks换行固定LF。
- [x] 本机devA/devB从origin/dev创建，未覆盖已有分支、未切换/重置工作区。当前指定协调者已安装本地coordinator配置。
- [x] 34项离线集成检查通过：角色缺失、A/B各自创建/快进/越界/直推/删除/改写/tag、旧旁路失效、多ref推送、安装器旧配置清理与保留其他钩子。包含5项真实git push到.local隔离裸仓库的场景，GitHub网络推送0次。
- [x] 文档链接/编号、脚本语法与差异检查通过；本轮未改业务代码、未提交/推送、未创建或合并远程PR。

## 改动文件与验证

- AGENTS.md、docs/git-workflow.md、docs/architecture.md、docs/decisions.md、README.md：职责、授权、流程、历史替代及实施边界。
- scripts/hooks/pre-push、scripts/install-git-hooks.ps1、scripts/test-git-hooks.py、.gitattributes：本地防误操作与标准库离线集成测试。临时仓库/结果位于忽略的.local/git-hooks-tests下，无真实项目数据或凭据。
- docs/progress.md、tasks/current.md及本归档：实际进度与交接。
- 本机命令：python scripts/test-git-hooks.py --shell D:/Git/bin/sh.exe --powershell <本机pwsh.exe>，34项通过；安装器-Role coordinator成功。测试不依赖真实GitHub合并，不宣称模拟检查提供服务端权限保证。
- 仅修改协作工具和文档，未重跑应用构建/业务测试；真实PR审查/并发head变化/合并/发布尚未验证。

## 待共享与人工配置

本轮新规则尚未提交或推送，另一设备仍可能读取旧ADR-016。当前GitHub只有master/dev，没有devA/devB；按用户明确提交/共享指令再发布规则与创建远程分支，两机安装钩子并验证首个PR。真正限制开发者与协调者合并权，需要独立GitHub身份/凭据和支持的服务端保护计划，尚未实施；不得擅自购买升级或公开仓库。本轮没有后台持续监听PR。

下一任务编号TASK-034，由协调者统一分配。
