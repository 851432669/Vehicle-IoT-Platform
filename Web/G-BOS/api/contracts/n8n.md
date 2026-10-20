# G-BOS临时n8n接入

最后更新：2026-10-14。TASK-017 / REQ-027 / ADR-007。

G-BOS直接复用本机旧VCU上传→n8n→解析/报告链，前端入口`/workspace/n8n`。5173总台只接汇总流量，不持旧工作流或G-BOS业务身份。当前本地显式开启接入、绑定租户000000；正式执行开关关闭。旧共享链尚未完成多企业隔离，只有G-BOS平台管理员且匹配绑定租户可调用；Controller同时校验superadmin角色与integration:n8n:query/upload/execute，Service再校验可信登录租户和用户。

## 自有接口

| 方法/路径 | 用途与权限 |
| --- | --- |
| GET /integration/n8n/status | query；enabled、tenantConfigured、executionEnabled、ingestReachable、n8nReachable及maxFiles/maxZipBytes/ownershipTtlSeconds，不返回私有Webhook/凭据/收件人 |
| GET /integration/n8n/batches | query；当前账号最近32个未过期的本站批次，不读取旧历史数据库 |
| GET /integration/n8n/batches/{batchId} | query；当前租户+当前用户批次的本地上传状态和回执 |
| POST /integration/n8n/batches | upload；JSON count 1..150，返回batchId/count/created；实际创建旧上传服务批次 |
| POST /integration/n8n/batches/{batchId}/files/{index} | upload；multipart file，索引0..count-1，每个ZIP最多10MiB，校验后缀/文件头/大小，返回batchId/index/name/size |
| POST /integration/n8n/batches/{batchId}/start | execute；JSON confirmExternalEffects=true，执行开关已开启且全部文件就绪时才提交；当前开关关闭，返回拒绝 |

批次ID为32位小写十六进制，仅访问本站当前账号创建的有效批次。GET回执不是正式分析结果：batchId/count/status/uploads（index/name/size），不含ZIP内容、旧业务记录或报告。

## 本地状态和存储

created等待上传→uploading部分上传→ready全部上传；未来经确认提交时submitting→submitted（只表示受理），超时或失败为uncertain，需要人工核查。缺文件、重复索引、已提交/提交中的批次不能重复写入；不自动重试上传或提交。旧服务也拒绝重复索引。模型、邮件和报告是否完成须在原n8n核查，当前无回调/结果查询接口。

归属/回执存G-BOS专用Redis的integration:n8n:legacy:batch/progress/index键，按可信租户和创建用户分隔，默认24小时，回执不延长归属期限。批次归属和进度显式编码JSON字符串，绕开上游NON_FINAL缓存序列化器不能读取final record的问题，不改变全局Redis配置。列表只保留最近32个有效引用；老上传文件由原上传服务保管，Redis过期不会自动删除文件。单实例同步限制是临时适配方案，生产分布式并发及多企业工作流待设计。

文件名移除路径分隔/换行并限制长度，ZIP入口只验证头，完整CRC/业务解析由原解析链负责。缓存失败、网络超时可能留下已创建或上传的旧批次；先检查回执/旧服务，不盲目重传。创建/上传本身不提交n8n执行。

## 错误与配置

沿用R.code，不能只判断HTTP200：400参数/文件无效；403角色/租户/执行开关/确认不符；404未知/过期/非本人；409重复或状态不允许；503禁用/未绑定/缓存不可用；502旧服务错误；504超时。框架注解参数校验沿用默认失败码500；调用方应判断R.code是否200并显示错误消息。旧响应正文/目标地址/模型输出不透传。

应用默认接入/执行均关闭；本地显式启用方法见[运行说明](../../README.md)。实际参数仅在忽略的backend.env和IDEA运行环境中，不写入前端、仓库或日志。旧5678编排器有独立登录，不接受G-BOS会话；只提供独立打开入口。

首次联调只使用自造ZIP验证健康、归属与上传，不读取或提交真实车辆包。正式模型/邮件联调需要明确本批次样本及实际外部效果，当前不执行。外部G-BOS参考站仍只读。

验证：TASK-017的33项后端、17项前端、38项实际n8n健康/上传/权限和19项两站检查均通过；浏览器helper初始化失败，按钮/视觉未验证。
