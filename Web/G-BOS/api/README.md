# G-BOS接口记录

TASK-023新增[公开官网路由/目录契约](contracts/public-website.md)：仅前端页面与本地公开数据，不是参考站抓包API或新增业务接口；不与业务车辆/租户数据混用。

最后更新：2026-10-14

网站开发与调研并行，未完成参考站调研不阻塞自己的基础认证开发。

| 目录 | 内容 | 当前状态 |
| --- | --- | --- |
| [contracts/auth.md](contracts/auth.md) | 自有认证、会话与基础权限接口 | 源码已复用，真实验证结果随TASK-013维护 |
| [contracts/n8n.md](contracts/n8n.md) | G-BOS旧工作流健康、ZIP上传和本账号回执 | TASK-017健康/合成ZIP/权限联调通过；正式执行关闭 |
| [contracts/simulation.md](contracts/simulation.md) | 21项功能的模拟业务API、状态、字段及权限边界 | TASK-016本地实现并通过接口检查；不代表实车接入 |
| [contracts/backlog.md](contracts/backlog.md) | 车辆/设备/地图/告警/报告契约待办 | 未设计路径或实现 |
| [contracts/site-metrics.md](contracts/site-metrics.md) | 5173总台与5174业务站的专用汇总流量通道 | 本地真实流量/授权边界已联调；生产采集后续设计 |
| [research/README.md](research/README.md) | 外部G-BOS只读观察与脱敏规范 | 实际参考站API数量0，后续补齐 |
| [research/endpoint-template.md](research/endpoint-template.md) | 新观察记录模板 | 模板，不是已观察接口 |

新增自己的接口时同时维护请求、响应、租户/角色权限、错误与测试；调研记录按证据递增编号，不把自己的接口写成外部网站接口。密钥、Token、Cookie、真实车辆/人员/报告值禁止入库。
