# 当前开发任务

最后更新：2026-10-13

## TASK-008：修复本地中文乱码与 IDEA 开发体验
- 创建日期：2026-10-13
- 最后更新：2026-10-13
- 状态：已完成
- 关联决策：ADR-004/006/008，架构不变。

## 目标与范围
用户截图显示动态菜单/示例数据乱码、IDEA 慢及运行项异常。独立数据库已确认 UTF-8 文本被 Latin-1 错误解读；IDEA 最新编译 0 错误，但内存紧张且正在索引 .local 环境/上游副本。
先备份、事务修复可精确还原的数据库文本，保护正常数据与秘密；初始化 SQL 显式 UTF-8；增加真实中文接口检查。用户已关闭 IDEA，备份后修复索引排除与运行入口。不删除数据卷、不开发车辆业务、不提交或推送。

## 验收条件
- [x] 独立库完整备份，292处可逆文本按主键及原值匹配事务修复；正常中文/密码保留，幂等扫描0。
- [x] 5个初始化SQL显式utf8mb4，Latin-1连接模拟中文导入通过；36项真实接口回归通过。
- [x] 8项无关目录排除、私有单一Application入口，实际IDEA模型与运行参数核对；重开IDE模型成功加载/退出索引模式。
- [x] 文档同步并将完整记录归档，不将未验证的交互标为通过。

## 改动文件
- Web/backend/dev/sql/001-platform.sql、002-workflow.sql：显式初始化连接utf8mb4。
- scripts/prepare-local-platform.py：初始化编码防护、私有Application入口/UTF-8与堆限制。
- scripts/repair-local-encoding.py：默认只读可逆扫描、私有备份/事务修复/精确缓存失效。
- scripts/configure-idea-local.py：IDE关闭保护、备份、索引排除与本地完整入口；保留Maven缓存。
- scripts/start-local-platform.ps1、stop-local-platform.ps1：JVM编码/堆限制；修复PowerShell7 JSON DateTime格式比较，仍核对PID/进程名/精确创建时刻。
- .run/README.md：入口说明；旧DromaraApplication-Local.run.xml已备份，不再作为缺凭据入口。
- README、docs/development.md、local-platform.md、environment.md、api.md、roadmap.md、progress.md及任务记录：当前事实与验证边界。
- 忽略的本地数据/IDE配置/备份/辅助验证记录，不入库。

## 验证结果
| 检查 | 实际结果 | 验证边界 |
| --- | --- | --- |
| 数据修复 | 12表292单元格，完整备份；事务原值匹配，0可逆候选剩余，正常中文/密码保留 | 本项目独立vehicle_iot_dev；未重导入/删卷/修改旧库 |
| 初始化与修复边界 | 5SQL明确SET NAMES；模拟Latin-1导入正常；CP1252控制码往返、正常中文/西文/ASCII不改通过 | 数据表文本；既有数据库内部DDL注释不属于本次页面数据修复 |
| 真实API | 两次36项全部通过，第二次运行于IDEA模块类路径启动实例 | 含5项中文路由/菜单/缓存字典/示例树/昵称，原登录/权限/双租户回归；测试数据清理 |
| 实际IDEA运行模型 | 29个运行模块/318项类路径，缺失0；同私有配置参数/环境启动13.505秒，8080回环监听 | 独立启动等价类路径，不称为IDEA按钮/断点验证 |
| IDEA重新加载 | 36模块Java21；只有Vehicle IoT - Dev本地入口，8项排除；日志模型Changes successfully applied、exit dumb mode | 内部Perflib/Markdown组件异常与系统内存压力仍见日志，主观交互/Debug未验证 |
| 语法与文档 | Python4脚本py_compile、PowerShell解析/相对链接核对通过 | 不重跑无关Java编译/前端构建：未修改业务Java/Vue源码 |
| 数据/隐私 | 用户和租户各1，OSS0，密码BCrypt校验正确，报告不含私有值 | 凭据/备份/IDE XML被忽略，未提交/推送 |

## 阻塞与未验证范围
本次确定的问题已完成修复。浏览器交互及IDEA按钮/断点未验证；系统内存仍紧张，IDE自身组件异常未宣称解决。截图仅有运行状态图标，缺少具体启动控制台异常；后续若单一正确入口仍失败，需核对最新首条异常及Caused by，不能猜测。
历史31项验收遗漏中文，已如实修正并补足5项。旧页面需退出重登并刷新，关闭旧乱码页签。

## 备份与交接
- 数据备份：.local/platform/encoding-backup-20261013-164101.sql，含私有数据，禁止提交。
- 原IDEA设置/旧运行项：.local/idea-usability-20261013-164451；最终配置前的可恢复备份另在165010/165257。
- 当前前后端/独立依赖运行；IDEA已打开。Run/Debug前执行 scripts/stop-local-platform.ps1 -Component backend，避免8080冲突；前端/依赖保留。
- 使用 [本地平台](../../docs/local-platform.md)。后续业务编号TASK-009，仍先明确车辆/样本/角色契约。

## 上一任务
[TASK-005：基础平台本地运行与登录隔离验证](TASK-005.md) 已完成。独立MySQL/Redis与前后端运行，31项真实加密登录/权限/用户及缓存双租户检查通过；配置、隐私扫描和测试数据清理完成。

## 当前交接
- 使用方法、密码文件位置及启动/停止见 [本地平台](../../docs/local-platform.md)。前后端与依赖保持运行。
- 浏览器交互/IDEA Debug操作、车辆/文件/后台业务/AI隔离未验证；基础验证不代表完整产品交付。
- 旧n8n最新观察已停止，临时接入/执行仍关闭，没有触发模型/邮件。
- 本次先修复可用性；后续业务仍需确认车辆字段/样本与角色细则。
- 没有明确业务契约时不自行创建车辆表/业务API。新任务使用 [任务模板](../../docs/templates/task.md)。
- 本地main无提交，未暂存/提交/推送。
