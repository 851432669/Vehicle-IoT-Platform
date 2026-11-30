# 维修工单试点

## 一条可闭环的流程

1. 在「工单 → 近 7 天重复报码」选择同车同码事件。报警管理、图文报告的冻结帧和 Agent 报警证据卡也能打开同一工单入口。
2. 核对报警前后各十分钟的子系统 CAN 采样，勾选确认并填写接单人完整账号。派单要求至少两次同码报警和至少一条同类采样。模拟与实际数据分别计数。
3. 接单人在自己的工单列表填写维修结果，提交后进入待复查。派单和每次状态变化都记录操作者、时间、版本和说明。
4. 有车辆范围权限的另一位人员复查。观察维修后同车同码有无复发。维修满十五分钟后需有至少两个不同采集秒的同类 CAN 样本，才能关闭。证据不足时保持待复查，复发可退回维修。后续新报警可以建立新工单。

报警证据显示现有采样来源和时间窗。采样不足时不能确认不存在故障。并发变更使用版本校验，同一车辆、故障码和数据类型同时至多有一张未闭环工单。

## 授权

| 岗位 | 授权 | 数据范围 |
| --- | --- | --- |
| 派单人员 | `gbos2:workorder:read` + `gbos2:workorder:dispatch` | 已授权的车辆 |
| 维修人员 | `gbos2:workorder:read` + `gbos2:workorder:repair` | 自己接单的工单可提交维修 |
| 复查人员 | `gbos2:workorder:read` + `gbos2:workorder:review` | 已授权的车辆，复查人不能是接单人 |
| 范围管理员 | `gbos2:workorder:read` + `gbos2:workorder:scope` | 本组织的车辆授权管理，其他操作仍需相应权限 |

V025 仅登记权限，不给现有角色自动授权。用现有角色权限目录分配菜单权限，然后在「工单 → 车辆授权」输入完整登录账号及车辆 ID，授权或撤销对应账号的单车访问。车辆授权管理操作进入现有操作日志。现有报警与报告模块仍使用各自的数据范围。

## 上线验收

- 核对服务器 `current` 的发布包、镜像摘要和健康检查。备份数据库后审核应用 `migrations/V025__repair_work_orders.sql`。发布脚本检查三张工单表，迁移和实际账号授权单独执行。
- 用同组织派单、维修、复查三个账号完成一组真实历史报警的核对和操作，并用另一个组织的账号确认无法读取该工单。验收后从隔离备份恢复工单和历史，并核对最新工单、角色、报警证据及 COS 回读。
- 内部 Actuator 的 `gbos.repair.workflow` 以步骤和结果记录次数和耗时。通过后端内网采集，保留成功率和 p95，给定车队和流量规模后再定服务目标。
- 使用 `node scripts/probe-public.mjs https://wisdommotorg-bos.cloud-ip.cc 3` 从公网测试登录、配置和 Actuator 屏蔽路径。命令使用公开只读请求，保持 TLS 校验开启。
- 2026-12-01 01:44（北京时间）的公网探测 9 次均停在 TLS 校验，客户端收到 Cloudflare Origin Certificate，错误为 `UNABLE_TO_VERIFY_LEAF_SIGNATURE`。没有 HTTP 延迟样本。请先核对公开域名是否经正确的 Cloudflare 边缘代理，或给直连入口配置受公开信任的完整证书链，再复测。 [Cloudflare 官方说明](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/troubleshooting/)
- 当前 Spring 6.2 的修复版本由 Spring 列为企业支持版，公开修复对应 Framework 7。正式打包沿用现有安全评估门禁，后端代码树变化后须复核；依赖升级需要单独验证兼容性。 [Spring 公告](https://spring.io/security/cve-2026-47884/) · [Spring 公告](https://spring.io/security/cve-2026-47890/)
