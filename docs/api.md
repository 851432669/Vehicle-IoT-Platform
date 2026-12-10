# 接口规范

最后更新：2026-10-22

## 当前状态
TASK-030新增高延迟模拟场景、前端TrafficSignal/TrafficAlert与已读/恢复展示；阈值、优先级和刷新重置行为见[异常视觉规则](traffic-operations.md)。无新增HTTP告警确认接口，不写服务端告警状态，不代表生产规则检测。

TASK-028流量主页与星环地球共用前端合成数据模型，服务器/地区/历史/P95未接真实采集，非新增REST契约。父子页面消息/字段/权限见[展示契约](traffic-operations.md)；原GET /ops/sites/gbos与两站白名单保持不变。

TASK-027新增5173 `/traffic` 原版视觉预览与 `/traffic/concept` 概念稿，不新增REST接口。均为显著标注的前端模拟；原版沙箱不持真实凭据、不调用业务API，有限视觉消息协议和本地模型见[效果契约](traffic-observatory.md)。原GET /ops/sites/gbos保持不变；没有把逐条业务请求或车辆位置引入总台。

TASK-023新增[公开官网前端路由/目录契约](../Web/G-BOS/api/contracts/public-website.md)：/vehicles及/vehicles/:id、分类和搜索仅本地公开静态目录，不是新增后端REST接口，不读取租户/车队数据或传递业务Token。验证码、认证、模拟业务及n8n契约不变。

TASK-019只调整前端展示与公开介绍路由，两站/介绍页不调用私有API；登录继续使用各自auth/code、auth/tenant/list、auth/login及用户身份接口，私有工作台保持原守卫。指标/模拟业务/权限/n8n契约未变，19项两站独立会话与仅汇总通道复验通过。浏览器已验证真实验证码/密码登录及退出，详见[UI验证](ui-rollout.md)。

TASK-017新增G-BOS[n8n本账号批次与回执](../Web/G-BOS/api/contracts/n8n.md)：GET status/batches/batches/{id}、POST创建/ZIP上传/受控提交。临时仅平台管理员+绑定租户，旧实际接入本地显式开启，正式分析/邮件关闭；没有虚构结果查询端点。

TASK-016新增[模拟业务契约](../Web/G-BOS/api/contracts/simulation.md)，包括GET快照、五类资源CRUD及告警/机务/充电动作。真实用户/角色/组织接口通过新界面复用，密码重置加密；后端权限与企业边界经实际临时账号验证。模拟字段仅对本地演示有效，真实接入接口另行确认。

TASK-014新增 [两站汇总流量契约](../Web/G-BOS/api/contracts/site-metrics.md)：总台/子站会话独立，专用只读指标与前端采集凭据分开。G-BOS新前端不读取RuoYi动态菜单，自己的路由不加载旧后台管理菜单；TASK-016业务与权限API见上文。

G-BOS独立业务站（ADR-011）已复用账号密码+验证码认证及基础租户权限，自有接口见 [认证契约](../Web/G-BOS/api/contracts/auth.md)，新增业务契约待办和参考站只读记录分别位于 [API目录](../Web/G-BOS/api/README.md)。实际参考站API仍为0，按用户要求边开发边保留接口，后续补齐观察；不以自有接口充当抓包证据。

后端RuoYi5.6.2；经/dev-api完成37项基础/中文/双租户检查，TASK-010新增动态路由确认无上游官网及未接入辅助后台。接口契约未改，车辆/导入API尚未设计；不把基础范围等同于全产品验收。

## 本地已验证接口范围（TASK-005）
GET /auth/code 保持验证码开启；POST /auth/login 使用 RSA 包裹的 UTF-8 AES 密钥和 AES/ECB/PKCS7 请求，并解析加密响应。GET /system/user/list、/system/user/getInfo、/system/user/{userId} 验证角色/租户边界；GET /system/config/configKey/vio.validation.marker 验证同名参数键 A/B 缓存隔离；POST /auth/logout 后旧 Token 被拒绝。

匿名读取、缺少加密头登录、无写权限新增、猜测他租户用户ID、客户端自带 tenantId 和跨租户密码均被拒绝或保持调用者的原租户范围。测试只用自己创建的临时企业/账号/参数，结束后清理，报告不保存密码/Token。HTTP成功需进一步检查 R.code。详细运行与限制见 [本地平台](local-platform.md)。

## 待确认规范
| 项目 | 状态 |
| --- | --- |
| 接口协议、基础路径、版本策略 | 待确认 |
| 身份认证、角色与数据权限 | 待确认 |
| 请求/响应格式及字段命名 | 待确认 |
| HTTP 状态码与业务错误码映射 | 待确认 |
| 分页、筛选、排序 | 待确认 |
| 时间格式、时区与单位 | 待确认 |
| 实时通信及设备遥测接入 | 待确认 |
| 幂等、限流、重试与超时 | 待确认 |
| OpenAPI 文档与契约测试 | 待确认 |

## 接口记录模板
```markdown
### 接口名称
- 状态：草案 / 已确认 / 已实现
- 关联需求与任务：REQ-XXX / TASK-XXX
- 方法与路径：待确认
- 用途及调用者：
- 认证与权限：
- 请求参数：名称、类型、必填、约束、单位
- 请求示例：仅使用虚构数据和占位符
- 响应字段与示例：
- 错误处理：状态码、错误码、触发条件、客户端处理
- 边界情况：空数据、非法输入、无权限、资源不存在、依赖失败
- 分页/幂等/并发策略：按适用场景填写
- 验证方式与结果：
- 兼容性与变更记录：
```

涉及 API 的任务须同步本文件中的契约；确认后再编码。示例不得包含真实 Token、密码、设备敏感数据或车辆轨迹。

## SaaS 契约设计检查点
多企业 SaaS 定位已确认，具体路径、鉴权协议和接口实现尚未确定。设计时覆盖：
- 从有效登录身份和企业成员关系确定租户；资源标识、查询参数或请求头不得单独作为访问授权依据。
- 车辆、遥测、故障、导入、文件下载、报表导出和实时订阅均有租户及资源权限检查。
- 导入需明确格式、单位、文件限制、处理状态、异常行、去重、重试与结果查询；不会预先假定已有上传接口。
- 设备上报须验证设备与租户/车辆归属关系；REST 用户认证不能直接代替设备认证。
- Agent 查询与写工具沿用调用者权限，记录工具与审批结果；通知和工单操作的审批策略待确认。
- 异常契约需说明越权、资源不存在、无效数据、重复事件、限流与依赖失败；选择响应规范时避免泄露其他租户资源存在性。

租户 A/B 的越权和订阅隔离用例将在实际 API 开发时执行；当前无实现，未验证。关联需求 REQ-009、012、015、016。

## 旧 n8n 临时适配 API
关联 REQ-005、REQ-009、REQ-015，决策 ADR-007。源码/专项模拟协议/旧服务历史健康及本次管理员禁用状态、普通租户拒绝已验证；实际创建批次、Redis 批次归属和正式分析未验证，接入与执行保持关闭。原流程与运行边界见 [接入说明](integrations/n8n.md)。

统一要求：有效登录、superadmin 角色和对应权限；服务端管理员/绑定租户再次校验。请求中不接受 tenantId、任意 URL 或旧系统任意批次标识。

| 方法与路径 | 请求 | data 回执 | 权限 |
| --- | --- | --- | --- |
| GET /integration/n8n/status | 无 | enabled、tenantConfigured、executionEnabled、ingestReachable、n8nReachable | integration:n8n:query |
| POST /integration/n8n/batches | JSON count，1..150，受配置上限约束 | batchId、count、status=created | integration:n8n:upload |
| POST /integration/n8n/batches/{batchId}/files/{index} | multipart 字段 file，ZIP；index 从 0 开始 | batchId、index、name、size | integration:n8n:upload |
| POST /integration/n8n/batches/{batchId}/start | JSON confirmExternalEffects=true；执行开关还须启用 | batchId、count、status=submitted | integration:n8n:execute |

batchId 是创建接口返回的 32 位小写十六进制标识；只能访问当前登录租户/用户登记的批次。索引必须小于该批次文件数，文件大小不超过 10MB（现有平台限制），ZIP 后缀及内容头必须有效。

创建示例：`{"count":2}`；创建回执为 R.data 内的 `{"batchId":"0123456789abcdef0123456789abcdef","count":2,"status":"created"}`，示例标识不能用于真实调用。提交示例：`{"confirmExternalEffects":true}`，仅用于已明确确认真实执行效果的操作，不是默认参数。

错误 code：400 参数/文件；403 权限/租户/执行确认；404 批次归属；503 禁用/配置/缓存；502 旧服务或回执；504 超时。按框架 R.code 判断业务结果，HTTP 状态不等于此业务 code。无自动重试、无执行完成查询接口；submitted 不能标为 completed。

## G-BOS 2.0 本地已编码契约（2026-10-28）
新增/gbos2/fleet/vehicles、/terminals、/bindings及/gbos2/alarms/{id}、/{id}/handling。接口方法、BO/VO、权限与范围见[2.0API](../Web/G-BOS%202.0/docs/API.md)。报警/资产事务及隔离通过H2测试，HTTP真实登录和生产数据库未验证；完整页面能力不因这些基础接口存在而标为完成。

### G-BOS 2.0 前端接入（2026-10-28）
前端类型化接入六个已编码业务接口和既有认证入口，未新增后端路径。分页/车辆和终端BO/绑定UTC时间/报警expectedVersion均有契约测试；409重读且不重试写入、401退出和只读按钮控制已通过合成浏览器验证。真实HTTP联调尚未验证。[视图对照](../Web/G-BOS%202.0/docs/前端视图与气泡按钮.md)。

### 车辆台账接口增量（2026-10-28）
/gbos2/fleet/vehicles扩展筛选，新增详情GET、版本PUT/DELETE、批量import和范围export；权限、BO/VO和限额见[台账契约](../Web/G-BOS%202.0/docs/车辆台账实施说明.md)。V003审计迁移须先应用。SQL/契约与合成UI已验证，真实HTTP/运行库未验证。

## TASK-036：统一网页头像与登录方式（2026-11-06）

统一网页新增同源 GET/POST /api/profile/avatar。使用已有HttpOnly会话，由固定业务后端getInfo确认tenantId/userId；客户端不提交用户或租户编号。GET返回当前用户图片，无头像时307到默认图片；POST为multipart avatar，接受PNG/JPEG/WebP、业务上限512KB，成功200返回版本URL，未登录401、来源不匹配403、文件过大413、类型不合法400。HTTP控制、业务服务、本地仓库分层；非SQL迁移。

/api/gbos/config新增loginMethods能力标识，短信/邮箱默认禁用；仅在真实后端服务和客户端授权配置后启用对应GBOS2开关。新增代理只放行短信/邮箱验证码两个明确路径，不开放通用resource代理。具体说明见[统一网页运行说明](../Web/G-BOS%202.0/web/README.md)。


## TASK-037：统一模拟读模型与验证码窗口（2026-11-06）

统一网页BFF在GBOS2_SIMULATION_ENABLED显式启用且当前可信租户/组织存在数据集时，为既有监控查询、运营统计和16个信号入口提供合成事实投影。接口路径及分页信封不变；功能权限来自原getInfo，资源集合由原后端的授权资产/监控查询确认，禁止客户端选择租户或本地文件。未启用、无数据集、非白名单动作继续使用原业务接口，资产及其他写操作不被模拟成成功。

样本范围2026-10-01至2026-11-05，北京时间，每车每天1000条、100辆共360万条；本机文件事实库+预聚合，不是MySQL遥测回填。raw明细最多200条/页，日/月/汇总按原用途投影，充电记录按真实合成样本的充电段识别。大屏仍读取POST /gbos2/monitor/query与/reports/screen，由父页面向受限iframe传递同一快照。

GET /api/gbos/auth/code增加expiresIn=60并签发HttpOnly签名挑战Cookie；POST /auth/login在服务器校验UUID绑定、签名及60秒期限，过期400，不依赖客户端倒计时。独立Java后端原验证码持久化期限未改变；该期限约束适用于统一网页入口。多实例需统一私有签名密钥。详情见[统一站点说明](../Web/G-BOS%202.0/web/README.md)。


## TASK-039：5175账号管理同源接口（2026-11-06）

/api/accounts仅管理员可用，会话为HttpOnly gbos2-session，身份与租户来自原生getInfo。GET支持pageNum/pageSize（1~200）及userName/status，默认不传创建日期，返回data.rows/total；GET /{userId}读取原生详情，密码不返回。POST新建、PUT编辑：userId（仅编辑）、userName、nickName、email、phonenumber、status（0/1）、level（admin/viewer）、password（仅新建6~30位）；组织使用创建者可信组织/编辑目标原组织，角色ID由服务器解析固定两类业务角色。PUT /{userId}/password接收password，DELETE /{userId}原生软删除。账号更新/重置/删除撤销被修改用户现有会话；内置管理员和本人账号不允许在此处改权、停用或重置。

统一响应{code:200,data}；HTTP401登录失效、403非管理员/跨租户、400表单或业务拒绝、409两类角色未配置、503不可用。控制器调用账号服务，再由固定原生API适配器持久化；无自动SQL迁移。非管理员车辆POST查询有白名单，写入和原生system管理代理返回403，不能仅靠隐藏菜单限制。版本库不保存会话、密码、私有连接配置。

## 车辆组织（2026-12-07）

应用 `V030__vehicle_organizations.sql`、`V031__vehicle_organization_membership.sql` 和 `V032__vehicle_organization_sibling_names.sql` 后，`GET /gbos2/vehicle-organizations` 向有效登录账号返回同企业的车辆组织树字段及车辆归属。组织的 `parentId` 为字符串 `0` 时表示顶层。同一上级的车辆组织名称唯一，不同路径可同名。车辆档案列表可以用 `organizationIds` 匹配一个或多个组织，工作台查看父组织时一并传入各级子组织。

管理员用 `POST /gbos2/vehicle-organizations` 提交 `name` 和 `parentId` 新增顶层组织或子组织，用 `PUT /gbos2/vehicle-organizations/{id}` 提交 `currentName` 和 `name` 改名。`PUT /gbos2/vehicle-organizations/vehicles/{id}/transfer` 接收 `fromOrganizationId`、`toOrganizationId`，在事务中保存车辆归属并记录操作人。车辆 ID、终端绑定、历史记录与同步回执沿用现有数据。

车辆组织没有独立的数据授权。已登录用户沿用现有功能权限并在所属企业范围内查询。输入无效返回 400，找不到同企业的目标组织或车辆返回 404，竞争更新返回 409。

## 车辆图文专题报告（2026-12-08）

`POST /gbos2/reports/vehicle-profile/query` 沿用会话对应的租户、授权车辆及北京时间查询范围，单次最多 31 天。故障汇报使用 `reportTemplate=fault_vcu`。可通过 `exactFaultLevel` 只统计某一级，省略时沿用 `minFaultLevel`，并可配合 `minFaultDurationSec`。回执 `faultReport.filters` 返回实际口径，`detailsTotal` 返回命中数，记录级附录返回前 500 条。

总体运行月报 `fleet_ops` 的 `fleetOps.dailySeries.energyMeasuredVehicles` 返回逐日能耗有效车辆数，`kpis.energyVehicleDays` 汇总有能耗观测的车辆日。百公里电耗缺失时随日返回排除原因。仅在活动车辆能耗覆盖完整且达到最低里程阈值时生成效率指标，已观测的零能耗保留为零。

能量回收 `regen_trip` 可在日期窗口内传入逗号分隔的 `regenDates`（最多 31 个北京时间日期），服务只对这些日期选择车辆并读取 VCU 逐秒归档。省略时分析整段范围。响应 `regenReport.selectedDates` 回显指定日期，`speedTimeDays` 返回按每 5 km/h 分箱的逐日行驶和回收秒数。对账字段缺少平台观测时返回 null。网页预览、图册和 PDF 的分析图表使用同一份报告数据，Markdown 保留结论、表格和计算口径。

筛选条件 `includeDataQuality=true` 附加 `dataQuality`。数据来自授权车辆的原站整车控制器逐秒归档。`days` 返回逐日覆盖、报文缺口及 DC/DC 状态缺失计数，`missingDays` 区分无报文和有报文无状态，`gaps` 每种类型保留最长的 50 个案例。相邻端点间隔达到 60 秒记为缺口，跨日缺口归到后一观测日。整日无归档的日期单列覆盖缺失。能量回收专题沿用 `regenDates`，未勾选日期也会分隔端点。`requestedVehicles`、`vehiclesWithArchive` 和 `checkedVehicles` 显示实际核查范围，单次最多解码 31 车日的归档。

筛选条件 `reportTemplate=vcu_data_quality` 直接生成整车控制器数据完整性专题。响应包含报告范围及 `dataQuality`，查询仅扫描该专题需要的授权车辆逐秒归档。站内分享保留专题类型，接收方打开时重新验证车辆范围。

## Cloud 上位机固件库

有效会话可用 `GET /gbos2/firmwares?page=1` 查看本租户已发布固件，用 `GET /gbos2/firmwares/{id}/file` 下载。目录每页展示 50 条，返回第 51 条表示还有下一页，下载响应的 `data.content` 为 Base64 编码的原始 HEX。目录包含固件名称、控制器型号、版本、文件名、字节数和 SHA-256。

管理员用 `GET /gbos2/firmwares?management=true&page=1` 查询含下架记录的目录。可用 `organizationId` 筛选组织及子组织。上传接口 `POST /gbos2/firmwares` 接收 `organizationId`、`name`、`deviceModel`、`version`、`fileName` 和 Base64 编码的 `content`，校验 512 KiB 以内的 Intel HEX 后发布。 `PUT /gbos2/firmwares/{id}` 接收 `name`、`organizationId`，`PUT /gbos2/firmwares/{id}/publication` 使用布尔字段 `published` 上下架。权限和租户均由服务端会话确定。

固件组织由管理员通过 `GET/POST /gbos2/firmwares/organizations` 查询或新增。新增时传 `name` 与可空的 `parentId`，通过 `PUT /gbos2/firmwares/organizations/{id}` 修改名称。组织按租户隔离，固件目录同时返回所属组织 ID 和完整组织路径。

固件文件存入已有私有 COS 的 `prod/telemetry-can/firmware-library/v1/` 前缀，目录及发布状态写入业务数据库。已下架或不属于当前租户的固件返回 404。上位机在每次烧录前重新下载并校验文件，之后沿用本地 HEX 的固件预检与烧录流程。

控制器型号和版本在租户内唯一。重试上传相同文件返回现有发布记录。替换同版本内容返回 409，已下架的版本通过发布状态接口重新发布。
