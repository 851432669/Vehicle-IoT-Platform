# 当前开发任务

## TASK-006：Web 工程迁移与前后端分层
- 创建日期：2026-10-13
- 最后更新：2026-10-13
- 状态：已完成
- 负责人：Codex
- 需求来源：用户要求网页工程放入 Web，分前后端，后端按 MVC、前端按架构分层。
- 关联需求：REQ-008 的 Web 部分及 REQ-015。
- 关联决策：ADR-006 已接受。

## 目标与范围
迁移工程到 Web/backend 和 Web/frontend，明确并落地前后端职责层次，保持已选 RuoYi 的租户、鉴权与加密行为。更新开发入口、资源配置和活动文档。
不开发车辆/导入新功能，不改数据库、不启动服务、不提交或推送。保留 TASK-005 待开始记录，完成后恢复它。

## 实际实现
- 使用原生 Move-Item，预先验证绝对源/目标在项目内、目标不存在；完整迁移代码、依赖、本地配置及已有产物。
- 移动前后 1113 个文件哈希一致，根目录不再存在 backend/frontend。
- 后端保留 RuoYi 实际 Controller/Service/Mapper/Domain/BO/VO；JSON/VO 对应 REST MVC 的视图数据，Vue 负责展示。
- 前端 334 个源文件物理分为 app、presentation、application、infrastructure、shared；修正导入、入口和动态图标/页面/生成类型路径。
- 保留原 HTTP 拦截器与 Pinia/router 的兼容集成，不将目录分层表述为已消除所有历史循环依赖。
- 添加两端 AGENTS、Web 导航和 web-architecture 文档；活动路径及导入脚本改为 Web 下工程。

## 验收条件
- [x] 检查 Git、规则、源码和路径引用，保留已有内容与待执行 TASK-005。
- [x] 移动完整工程至 Web，验证初始文件哈希一致，根目录无重复工程。
- [x] 明确后端现有 MVC 分层并添加适用规则。
- [x] 实际整理前端五层与相关入口、模块/资源路径。
- [x] 在迁移后位置重新编译后端和构建前端。
- [x] 最终核对动态页面、MVC 路径、文档链接、脚本语法及忽略规则。
- [x] 同步进度、归档本任务，恢复 TASK-005 待开始状态。

## 改动文件
移动根目录 backend/frontend 至 Web/backend、Web/frontend；前端目录与导入路径；index.html、Vite 类型/图标生成配置；新增 Web/README.md、两端 AGENTS.md、docs/web-architecture.md、scripts/reorganize-web-frontend.mjs；更新根 AGENTS、README、来源、架构、开发入口、环境、决策、进度及 import-ruoyi.ps1。

## 验证结果
- 目录移动文件完整性：1113 文件哈希一致。
- 后端：Web/backend 下 Maven -B -ntp -pl ruoyi-admin -am -DskipTests compile，32 模块 SUCCESS，退出码 0。
- 前端：Web/frontend 下 npm run build:prod，退出码 0。
- 最终结构检查：756 个既有后端文件哈希未变、54 个动态 Vue 页面相对清单一致；MVC 路径和脚本语法检查通过。归档后 26 个项目文档、74 个相对链接、16 项需求和 6 个决策引用零错误；配置/产物忽略规则通过，锁文件允许入库，根目录无重复工程，TASK-005 待开始状态已恢复，暂存区为空。
- 单元/集成测试、独立类型检查、应用启动、登录与跨租户隔离：未验证。

## 剩余问题与交接
无本次迁移阻塞。运行配置、项目数据库/Redis/密钥、登录及租户隔离仍在 TASK-005 待执行，不将其归档为已完成。车辆与导入业务字段/样本仍待确认。

