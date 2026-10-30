# TASK-044：G-BOS 2.0 1.0.0发布

日期2026-10-30。用户指令：先发布吧。执行：Codex协调者。状态：进行中（发布准备完成，最终结果以master PR/标签/Release为准）。

范围：审查确认最新head及本地验证；PR #18进入审查分支、PR #17合dev；集成编号；独立产品发布说明和源码/构建包；dev→master merge commit；gbos2-v1.0.0附注标签与GitHub Release。

不修改应用源码；根平台VERSION保持0.1.0；不改变A/B任务。56后端/101 HTTP/58页及IAM证据沿用经树哈希核对一致的版本，未声称生产或实车验收。整体TASK-043的剩余业务仍进行中。

验收：主分支仅经PR更新、发布标签指向实际master合并、资产无私有凭据且校验值可用、最终说明含未完成项。关联发布说明docs/releases/gbos2-v1.0.0.md。
