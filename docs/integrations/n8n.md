# 旧 n8n 工作流临时接入

最后更新：2026-10-14

## G-BOS当前接入（TASK-017）
用户要求G-BOS先接入旧n8n。当前5174的“工作流→n8n工作流”已实现，G-BOS8081本地显式启用接入、绑定000000，正式执行仍关闭；5173总台不参与业务上传/身份。仅本地平台管理员+绑定租户可调用，普通企业拒绝。

旧四个正式容器已恢复并通过健康检查，恢复前采用只读挂载元数据检查，32工作流、4活动工作流，仅表单/Webhook/子工作流触发，无待执行。检查不复制私有数据库/凭据。后端33项专项、前端17项和38项真实健康/上传/归属/权限联调通过，两站19项汇总/会话回归通过；测试合成ZIP与Redis记录/临时企业均清理。

新增本站批次列表/详情及上传回执（最近32个有效引用，24小时归属），不读取旧工作流历史/报告数据库。修复final record不能通过上游NON_FINAL Redis序列化器读取的问题：G-BOS的归属/进度显式存JSON字符串，不修改全局Redis设置或原总台代码。重复索引、缺文件、提交中/已提交拒绝，超时标为待核查，不自动重试；正式分析关闭。

最新执行ID1143在联调窗口保持一致，没有新增执行。本次观察到旧历史行数在服务运行后减少，原因未验证（可能是旧保留/清理策略）；因此以最新执行ID核查新增执行，不用历史总数变化推断本次分析。适配器不修改其数据库或工作流。正式实车解析、模型效果、邮件和结果回调未验证，浏览器工具Windows沙箱初始化失败，按钮/视觉未验证。操作与错误详见[G-BOS契约](../../Web/G-BOS/api/contracts/n8n.md)和[运行说明](../../Web/G-BOS/README.md)。

以下为旧接入历史记录，当前运行状态以上文为准。

## 来源与现状
用户要求暂时复用之前做的 n8n 工作流。已定位旧聊天“你能接管n8n 创建自动化工作流吗”，并读取该项目 work/workflow-stack/README.md、work/vcu_ingest/server.py。

旧项目位置：C:\Users\zeng_weibo\Documents\Codex\2026-09-22\n。
Compose 项目为 vcu-workflows，服务为 n8n、vcu-ingest、vcu-parser、vcu-report。2026-10-13 初次检查四个正式容器均为 Exited；核对活动触发器及待执行记录后，使用 docker start 恢复原四个容器，没有重建容器、启动回退容器或修改旧流程/数据卷/凭证。

临时后端适配器已实现。17 项专项测试通过，其中 16 项验证模拟协议、权限边界及 YAML 配置，1 项使用生产 HTTP 客户端对实际 n8n 和 vcu-ingest 执行只读 GET /healthz，均返回健康。检查前后工作流数量为 32，执行记录均为 success 321 / error 17，未增加执行。真实平台登录、Redis 归属存储和正式批次联调尚未验证。

TASK-005 后续更新：本地平台登录/Redis 已运行验证，管理员读取禁用状态及普通租户访问拒绝通过；新批次归属仍未实测。2026-10-13 最新容器清单显示旧四服务再次停止，本次基础平台验证未再次启动旧链。接入/执行保持关闭，正式联调需重新核对旧服务健康，不用此前健康结果证明当前在线。

恢复前核实的活动入口为子工作流、表单和 Webhook，没有发现定时/轮询触发器或待执行记录。本次未提交表单、Webhook 或批次。以后重启仍需重新核对活动入口，不能把本次观察当作永久保证。

## 调用边界
```text
平台 API Controller → N8nWorkflowService → LegacyN8nClient
                                         ↓
                                   vcu-ingest
                                         ↓
                                  原 n8n 工作流
                                         ↓
                                  解析/报告服务
```
代码位于 Web/backend/ruoyi-admin/src/main/java/org/dromara/web/integration/n8n，按 controller、service/impl、domain/bo、domain/vo、client、config、security、store 分层。没有改写车辆核心业务，也不使用 n8n 管理 API 导入或覆盖工作流。

原流程会调用模型和发送邮件。默认接入与执行分别关闭；正式提交还要求请求体明确确认外部效果。当前开发助手没有提交真实文件、调用模型或发送邮件。

## 已核实的旧协议
| 方法 | vcu-ingest 路径 | 请求 | 成功回执 |
| --- | --- | --- | --- |
| GET | /healthz | 无 | 200，status=ok |
| POST | /api/batches | JSON count，1 至 150 | 201，batch_id 为 32 位小写十六进制 |
| PUT | /api/batches/{id}/files/{index}?name=... | 原始 ZIP 字节与 Content-Length，索引从 0 开始 | 201，index/name/size |
| POST | /api/batches/{id}/start | 无 | 202，batch_id/count/status=submitted |

旧上传端口实际绑定 127.0.0.1:8766，n8n 宿主端口为 5678；解析/报告服务仅在旧 Compose 内部调用。适配器沿用上传服务的内部 n8n Webhook，不猜测或复制其私有 Webhook/模型/邮件配置。

submitted 只表示受理，不能标为分析完成或邮件已发送。旧协议没有批次结果查询/回调接口，本次不编造查询能力或接管历史结果数据库。

## 临时权限与归属
- 仅平台管理员允许调用；Controller 有 superadmin 角色与 integration:n8n:query/upload/execute 权限声明，Service 再次核对平台管理员身份。
- 必须设置一个实际 bound-tenant-id，并与服务端登录上下文租户完全匹配；请求体不允许自带 tenantId 或目标 URL。
- 创建成功的批次按租户+批次键在 Redis 保存创建用户与文件数，默认 24 小时。只能上传/启动本用户创建且未过期的批次；旧系统其他批次及历史记录不能通过此接口访问。
- 旧系统没有完整 SaaS 隔离语义，临时适配不面向所有企业开放。它不是多企业正式工作流方案，不能把这些访问限制当作旧数据库已完成隔离。
- 未绑定、禁用、缓存不可用时拒绝操作；不回退到无租户或匿名访问。

## 配置
模板见 [后端配置示例](../../Web/backend/.env.n8n.example)。Spring 读取环境变量，不会自动加载 .env 文件；实际配置应由运行环境注入，真实密钥不能写入仓库。

| 配置/环境变量 | 默认 | 用途 |
| --- | --- | --- |
| integration.n8n.enabled / VIO_N8N_ENABLED | false | 健康检查、创建和上传入口开关 |
| integration.n8n.execution-enabled / VIO_N8N_EXECUTION_ENABLED | false | 正式启动旧工作流的独立开关 |
| bound-tenant-id / VIO_N8N_TENANT_ID | 空 | 必须明确绑定实际登录租户 |
| ingest-base-url / VIO_N8N_INGEST_BASE_URL | http://127.0.0.1:8766 | 已核实的本机旧上传入口 |
| n8n-base-url / VIO_N8N_BASE_URL | http://127.0.0.1:5678 | 仅用于健康检查 |
| connect-timeout / request-timeout | 3s / 35s | 连接与整个请求期限，不超过 5 分钟 |
| ownership-ttl | 24h | Redis 批次归属有效期 |
| max-files / max-zip-bytes | 150 / 10485760 | 当前适配上限，与平台 10MB 单文件限制一致 |

原上传服务支持单 ZIP 最大 64MiB；本平台暂保留已有 10MB multipart 限制，不为临时接入修改全局上传上限。文件名需 ZIP 后缀，内容头需 PK0304；完整解析/CRC/业务校验仍由原解析链负责，不宣称入口完成全部档案验证。

## 错误与重试
返回框架 R 响应，ServiceException 的 code 放在 R.code；既有全局处理器不保证将该值设为 HTTP 状态。调用者必须检查 R.code/data，不能只判断 HTTP 200。

主要错误：400 参数或 ZIP 无效；403 管理员/租户/执行确认不符；404 批次无归属或已过期；503 禁用、未配置、缓存不可用；502 旧服务不可达、拒绝或回执错误；504 超时。

使用 HTTP/1.1；回环地址直接连接，其他地址沿用进程默认代理选择。已验证实际宿主机健康路径。不自动重试，不跟随 HTTP 重定向；响应 JSON 限制为 64KiB。错误不透传旧响应体、收件人、模型输出或目标 URL。超时/无效提交回执时，旧工作流可能已经受理，必须先人工核查执行状态，避免重复提交。

## 正式联调前
1. 完成 TASK-005 的平台登录、数据库/Redis 和密钥准备，选择实际绑定租户。
2. 重新核查旧服务健康与工作流外部效果；本次已恢复原正式容器，不要同时启动历史回退容器，不删除旧持久卷。
3. 先只开启 enabled，保持 execution-enabled=false，验证 GET status 与经确认的上传样本。
4. 对具体样本和实际模型/邮件效果明确确认后，才开启 execution-enabled 并提交 confirmExternalEffects=true。
5. 核查原 n8n 执行回执和结果，之后再设计租户化结果存储、回调和普通企业访问。当前这些均未完成。

接口明细见 [API 文档](../api.md)，当前状态见 [开发进度](../progress.md)。

## 专项验证命令
在 Web/backend 执行：
```powershell
# 默认仅离线验证；显式设置此变量才额外执行两个只读健康 GET。
$env:VIO_N8N_LIVE_HEALTHCHECK = 'true'
mvn -B -ntp -pl ruoyi-admin -am '-Dtest=N8n*Test' '-Dsurefire.failIfNoSpecifiedTests=false' '-DskipTests=false' test
```
本机使用 IDEA 内置 Maven 和 JDK 21 执行上述参数，17 项测试、0 失败、0 错误、0 跳过，32 个 reactor 模块全部 SUCCESS。该检查不创建或上传批次，不验证正式分析、模型和邮件。
