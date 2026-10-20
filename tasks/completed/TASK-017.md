# TASK-017：G-BOS临时接入旧n8n工作流

最后更新：2026-10-14
状态：已完成（连接/上传/本账号回执范围）。REQ-027 / ADR-007。

## 目标与范围
用户要求G-BOS先接入之前的n8n工作流。复用本机VCU上传→n8n→解析/报告链，保持原流程/凭据配置、复用既有数据卷与独立登录；G-BOS本地管理员与000000绑定。5173不参与业务身份或上传，仅接汇总指标。正式模型/邮件执行仍关闭；外部G-BOS参考站只读。

## 验收清单
- [x] 核查原活动触发器/待执行，通过只读元数据恢复原四正式容器，n8n/ingest/parser/report健康。
- [x] G-BOS新增工作流入口、连接/限制、ZIP批次创建/上传、本账号列表/详情及回执，不显示虚构分析完成。
- [x] G-BOS Redis归属/进度持久化，平台管理员/绑定租户/本人验证、24小时期限和32个引用；普通企业拒绝。
- [x] 重复索引、缺文件/重复提交拒绝；执行须独立开关与外部效果确认，当前关闭；异常不自动重试。
- [x] 合成ZIP实际上传与读取/权限、最新执行ID核查及临时文件/Redis/账号清理，未运行分析/邮件。
- [x] 相关构建/类型/测试及契约/进度同步，保留两站会话与汇总边界。

## 改动文件
- 后端web/integration/n8n：Controller列表/详情、Service、BatchStore/Redis实现、StatusVo及新增BatchViewVo；N8nWorkflowServiceTest与新增store/N8nRedisCodecTest。归属/进度改存显式JSON字符串，修复final record与继承NON_FINAL缓存格式不兼容；没有修改全局Redis配置。
- 前端：WorkflowPanel.vue、application/infrastructure的workflows.ts、shared的workflow-types/rules；auth.ts multipart/可选超时、catalog、router、FleetConsole、fleet.css；workflows.test、workflow-transport.test及既有simulation.test菜单覆盖保留21业务+新工作流。
- scripts：audit-n8n-startup.py（只读元数据，无数据库复制）、configure-n8n.py（本地显式启用，执行关闭）、verify-n8n.py（合成ZIP实际检查/清理）、verify.py跟随本地显式开关。
- 文档：G-BOS运行/API/n8n契约；根README、architecture、requirements、decisions（ADR-007实施补充）、api、web-architecture、integrations/n8n、progress及当前/归档任务。
- 私有运行配置/IDEA环境在忽略目录，原配置备份；原n8n及总台代码未修改，未提交或推送。

## 验证
| 检查 | 结果 |
| --- | --- |
| Maven -o -B -ntp -pl gbos-admin -am -Dtest=N8n*Test,SimulationServiceTest,AuthenticationLoggingTest,SiteTrafficTest,PlatformConfigurationTest -Dsurefire.failIfNoSpecifiedTests=false -DskipTests=false package；VIO_N8N_LIVE_HEALTHCHECK=true | Java21成功，33测试，0失败/错误/跳过；含真实旧服务健康和缓存格式/权限/错误回归 |
| npm run typecheck / npm run build:prod | 通过，192模块 |
| GBOS_LIVE_TEST=1 npm test | 17测试通过，含真实认证与HTTP multipart边界、顺序上传/不自动执行/无盲重试/缓存跨账号保护 |
| verify-n8n.py | 38项通过：实际健康、合成ZIP上传、回执读取、G-BOS Redis TTL、错误/普通租户拒绝、执行开关拒绝与清理 |
| verify-sites.py | 19项通过：两站会话隔离、白名单汇总/真实前端与API流量，不转业务内容 |
| 元数据/健康 | 原32工作流、4活动，无自动触发/待执行，最新执行ID1143在联调前后不变；四服务健康，5678首页HTTP200 |
| 清理与秘密/语法检查 | 自建ZIP批次、Redis归属/回执、临时企业/用户已清理；105相关源码/文档私有值扫描、Python与PowerShell语法通过 |
| 文档链接/编号 | 最终检查通过，见progress |

## 已知限制
旧共享链暂不向普通企业开放，尚无完整多企业工作流隔离。当前执行开关false，只能上传准备；正式车辆样本/模型效果/邮件发送和结果回调未验证。submitted仅受理，缺少真实结果接口，需原n8n核查。Redis过期不删除旧服务文件，缓存/网络不确定时不盲重试；单实例同步不是生产分布式锁。未知活动节点或待执行会阻断启动审计，需重新评估。

浏览器自动化初始化失败：windows sandbox helper_unknown_error；点击/视觉未验证。只读审计观察到历史行数减少，原因未验证（可能为旧保留策略）；以最新执行ID而非历史总数核查新增任务，适配器不写原n8n数据库。数据库复制曾被自动审批拒绝，已使用容器内只读元数据安全替代，无需敏感导出。

## 交接
入口[工作流](http://127.0.0.1:5174/workspace/n8n)，[使用说明](../../Web/G-BOS/README.md)，[API](../../Web/G-BOS/api/contracts/n8n.md)。两站与旧链保持运行；TASK-018待分配，TASK-012调研继续保留。未经明确授权不提交/推送，不启用正式模型/邮件执行。
