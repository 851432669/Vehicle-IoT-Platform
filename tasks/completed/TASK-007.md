# 当前开发任务

## TASK-007：临时复用旧 n8n 工作流
- 创建日期：2026-10-13
- 最后更新：2026-10-13
- 状态：已完成
- 需求来源：用户明确允许后端先暂时接入之前做的 n8n 工作流。
- 关联需求：REQ-005、REQ-009、REQ-015。
- 关联决策：ADR-007 已接受。

## 目标与范围
复用旧 vcu-workflows 的车辆 ZIP 批次链，实现明确的后端适配入口并验证实际协议。旧流程/凭据/卷保持不变，完整 SaaS 工作流另行设计。
默认不开启正式执行，不自动上传真实数据、调用模型或发送邮件；不改变数据库，不提交或推送。

## 已完成
- [x] 检查 Git、后端规则与当前任务，保留原待开始 TASK-005。
- [x] 通过旧聊天和本地源码定位上传/n8n/解析/报告四服务，核对端口和具体协议。
- [x] 实现 REST Controller、Service、HTTP client、BO/VO、配置与 Redis 归属接口。
- [x] 管理员/单租户限制、批次创建者校验、执行开关和显式确认，禁用时无网络请求。
- [x] 明确超时、响应大小、重定向及无自动重试；不透传旧服务私有错误体。
- [x] 16 项专项离线测试通过，含真实回环 HTTP、归属/租户/执行开关和完整 YAML 解析。
- [x] 核对旧自动触发器，恢复原四容器并通过实际 HTTP 客户端只读健康检查。
- [x] 核对文档、配置、脚本语法与 Git 状态。
- [x] 明确真实平台联调未验证及解除条件，同步最终状态并恢复 TASK-005。

## 验证结果
启用 VIO_N8N_LIVE_HEALTHCHECK=true 后运行 Maven -pl ruoyi-admin -am '-Dtest=N8n*Test' '-Dsurefire.failIfNoSpecifiedTests=false' '-DskipTests=false' test：17 测试、0 失败、0 错误、0 跳过，32 个 reactor 模块全部 SUCCESS。包括 16 项离线验证与 1 项实际两服务健康验证。
初次四容器为 Exited，核对活动入口无定时/轮询及无待执行记录后，仅使用 docker start 恢复原正式容器。实际生产客户端 GET n8n/上传服务 healthz 通过；工作流 32、success 321/error 17 前后未增加。没有真实批次、模型或邮件副作用。
最终核对 28 个文档、88 个相对链接、16 项需求与 7 个决策，零错误；PowerShell 脚本解析及忽略规则通过。TASK-005 已恢复为待开始；Git main 无提交，暂存区为空。
框架真实登录、角色声明、Redis 实例、正式 n8n 分析/模型/邮件结果：未验证。

## 改动文件
Web/backend/ruoyi-admin/src/main/java/org/dromara/web/integration/n8n/；对应四个测试类（17 个测试）；application.yml；Web/backend/.env.n8n.example；scripts/import-ruoyi.ps1；docs/integrations/n8n.md；README、需求、架构/Web 分层、API、决策、路线图、进度和任务文档。

## 当前交接与未决项
旧链包含模型和邮件效果，不继承旧聊天中特定实测的外发授权作为新批次默认授权。
平台基础运行、Redis 和实际绑定租户尚未准备，真实联调需完成 TASK-005。旧服务已恢复，健康通过，但不等于平台 API 运行验收或分析完成。
详情见 [旧工作流接入](../../docs/integrations/n8n.md) 和 [开发进度](../../docs/progress.md)。
