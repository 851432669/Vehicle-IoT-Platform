# Git分支、ZCode工作区与版本循环

最后更新：2026-10-24。当前以ADR-018 / TASK-034为准，替代ADR-017的固定devA/devB模型。master/dev保留，禁止重建或改写历史。

## 分工

| 分支/目录 | 负责人 | 规则 |
| --- | --- | --- |
| master | Codex协调者 | 稳定发布；用户批准发布后，经dev→master PR合入 |
| dev | Codex协调者 | 开发集成；开发改动只能通过PR合入 |
| dev-a/<类型>/<Issue号>-描述 | A电脑的ZCode | 每项任务从最新origin/dev新建，完成后提PR到dev |
| dev-b/<类型>/<Issue号>-描述 | B电脑的ZCode | 同上，一次一个待合并任务 |
| codex/TASK-XXX-描述 | Codex协调者 | 用户授权的规则、集成说明或发布维护，同样走PR，不直推dev/master |

类型为feat、fix、test、docs、refactor、chore，描述使用小写连字符。例如dev-a/fix/2-license-format、dev-b/test/3-native-validation。不能用dev/a/...：现有dev引用会与dev/...引用路径冲突；实际Git隔离仓库检查已覆盖。

A/B均为ZCode，当前用户指定的本对话Codex是协调者。开发agent可为明确分配任务提交、推送自己前缀的分支和创建PR，不能自审自合。Codex审查通过后已获授权合dev；master发布由用户明确发布指令触发，不能把开发集成当作自动正式发布。同账号/令牌不能区分具体agent，角色配置不是身份锁。

## 开发循环

1. Codex分配Issue、TASK编号、执行方与任务范围；先读取dev上的规则与进度，确认工作区没有他人未提交改动。
2. 每个新任务fetch最新dev，并在自己的工作目录建立新分支，不复用devA/devB或上一任务分支：

```powershell
git fetch origin
git switch --no-track -c dev-a/fix/2-license-format origin/dev
```

B将dev-a换为dev-b。Issue号必须使用实际分配的GitHub Issue，示例不是预分配任务。

3. 实现一个小改动，执行相关测试，在任务记录与PR中说明改动、测试、未测项目和风险；只暂存本任务文件，保留用户其他改动。
4. ZCode推送本任务分支并提PR，base选择dev。送审后不混入下个任务；有问题继续推送同一分支修复。已推送历史不rebase/强推，同步用git fetch origin和git merge origin/dev。
5. Codex检查最新head SHA、base、任务范围、两站/租户边界、敏感信息、验证证据和文档；有重要问题或验证不足不合并。新提交使先前审查失效；base变化影响验证时重验。合并时校验预期head SHA。
6. 任务PR→dev默认squash merge，一任务一个集成提交；已获审查通过的合并授权无需重复询问。确认合并/版本说明后，由Codex创建递增开发集成附注标签。A/B每人最多一个待合并任务，不堆积依赖分支。
7. 合并后旧任务分支不再开发；确认提交已在PR中集成后可按授权清理。下一任务重新fetch，从最新origin/dev建立新分支。不要重置仍有未提交工作的worktree。

## 同机隔离：A必须使用自己的worktree

当前Codex工作目录为D:/Work/Vehicle-IoT-Platform；A的ZCode不能同时在这个目录切分支、暂存或提交，应打开独立worktree。B在另一电脑有独立克隆，不与该目录冲突；B本机若有多个agent，同样各用独立worktree。

本机为A准备的位置：D:/Work/Vehicle-IoT-Platform/.local/worktrees/zcode-a。初始以origin/dev的detached HEAD待命，实际任务到来后按前文创建dev-a/...分支。Git只复制已提交文件；本机.local凭据、node_modules、target等不会自动共享，A需按任务准备依赖。不要并行启动相同网页端口或并行修改同一开发数据库。

worktree隔离工作文件、索引和HEAD，但对象库/分支引用及普通Git配置共享。安装器启用extensions.worktreeConfig，并用git config --worktree分别保存角色、agent与hooksPath，避免A安装开发角色覆盖Codex协调者。新worktree应重新安装，不能因共用仓库就假定已有角色。详见[Git官方worktree文档](https://git-scm.com/docs/git-worktree)。

```powershell
# 在A自己的worktree执行：
./scripts/install-git-hooks.ps1 -Role developer -Agent a
# B自己的克隆/工作目录：
./scripts/install-git-hooks.ps1 -Role developer -Agent b
# 用户指定的Codex协调者工作目录：
./scripts/install-git-hooks.ps1 -Role coordinator
```

worktree路径和角色配置是本机设置，不写生产密钥。不要使用git config --local vehicleiot.role给同仓库不同worktree分配角色。Git版本需支持worktreeConfig；本机Git 2.55已核对。

## 集成版本与正式版本

| 类型 | 示例 | 变化时机与维护方 |
| --- | --- | --- |
| dev集成编号 | dev-r0001、dev-r0002 | 每个PR合入dev后，Codex取远程最大编号加一并创建附注标签 |
| 正式软件版本 | 0.1.0、0.1.1、0.2.0 | 用户确认说明并批准正式发布；修复patch、小功能minor |

Codex统一维护VERSION、CHANGELOG.md和docs/releases目录；A/B不修改这些文件、不创建标签，只提交任务和测试说明。开发说明合并前由Codex核对，正式说明由用户批准。首次基线0.1.0以本次用户“提交并推送master并写说明”的明确发布授权实施。

每个dev编号通过git tag -a创建，绑定PR实际合入dev的提交，不绑定任务分支head；附注和docs/releases/dev-rNNNN.md记录Issue、PR、执行方、Asia/Shanghai日期、修改内容、测试、未验证项、残余风险与下一步。标签合并后才创建，实际merge SHA放附注中，避免提交内自引用自身SHA。标签创建/推送失败时先补齐该次集成记录，不继续跳号；编号冲突则重新核对远程，不移动已发布标签。

dev→master采用merge commit，保留发布历史，在实际master合并提交创建vX.Y.Z附注标签。发布代码基线不等于部署生产。每次合并/发布说明使用对应PR和标签保存，不能只留在聊天；当前没有后台持续监听PR，用户发PR或要求检查时由Codex执行审查。

## 本地钩子与真实权限边界

pre-push拒绝直推/删除dev/master、删除引用、非快进更新和移动已存在tag；developer只能推送自己dev-a/...或dev-b/...合法任务分支，不能发布标签，也不能修改协调者版本文件。未安装worktree角色时拒绝推送；ALLOW_DEV_PUSH旧旁路失效。Codex可推送明确授权的维护分支和新版本标签，仍必须通过PR更新dev/master。

这些是可修改的本地防误操作设置，不能约束GitHub网页/API；不能靠coordinator环境变量或共享账号实现身份认证。此前免费私有仓库服务端保护API返回403，当前未升级/未设置独立GitHub身份，服务端强制隔离尚未实施。不能擅自公开私有仓库、购买计划或使用--no-verify绕过流程。

## 本次迁移与发布

TASK-033本地固定devA/devB方案被ADR-018替代，两个无独立提交的旧本地分支已安全清理。既有master/dev未重建。维护PR #2已集成dev并创建dev-r0001；发布PR #3已合master，0.1.0附注标签与GitHub Release已创建。dev-r0002用于回填实际发布与验收文档，不更改正式软件版本。配置备份、凭据、依赖和生成物留在本机；A的独立worktree与角色已准备，但应用依赖、B电脑安装和服务端身份隔离仍需另行验证。

[master](https://github.com/851432669/Vehicle-IoT-Platform/tree/master)、[dev](https://github.com/851432669/Vehicle-IoT-Platform/tree/dev)、[版本说明](../CHANGELOG.md)。

## 2026-10-30：独立产品发布标识

用户批准G-BOS 2.0先发布1.0.0模拟数据基线。该产品由Web/G-BOS 2.0/VERSION独立维护，正式附注标签采用gbos2-v1.0.0，根平台VERSION0.1.0和v0.1.0不变。依然遵循PR合dev、dev→master使用merge commit，再在实际master提交打标签/Release的规则，不直推主分支，不移动旧标签。
