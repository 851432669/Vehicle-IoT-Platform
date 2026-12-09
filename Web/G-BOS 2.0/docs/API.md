# 本地已编码接口

## 上位机账号与密码找回

| 方法与路径 | 权限 | 输入和结果 |
| --- | --- | --- |
| POST /api/gbos/auth/account-recoveries | 图形验证码及同次挑战 Cookie，按 IP 限流 | 提交租户、账号、验证码和 UUID。已存在的账号与未找到的账号返回相同回执。 |
| GET /api/gbos/gbos2/account-recoveries | 当前租户的有效平台管理员 | 支持分页，返回申请编号、账号、时间和状态。 |
| POST /api/gbos/gbos2/account-recoveries/{id}/{decision} | 当前租户的有效平台管理员 | 使用 APPROVED 标记已处理，REJECTED 标记拒绝。已处理申请再次提交审批时返回冲突。 |

管理员在「权限管理 → 账号管理」核对申请人身份并使用现有重置密码操作。「账号申请 → 密码找回」登记处理结果。客户端只提交申请，重置密码继续遵守现有数据范围和账号限制。

上线前需应用 `V034__account_recoveries.sql`。同一租户及账号最多保留一条待处理申请，已处理申请留作追溯。

2026-10-30更新：以下首批接口说明为历史记录；3008新增完整契约和真实验证边界见[API-3008.md](API-3008.md)。

下表记录首批能力；当前车辆台账增量与新增权限详见本文末节及车辆台账实施说明。

前缀/gbos2，沿用既有会话和Sa-Token权限。tenantId/deptId/userId来自会话，不接受客户端设置。返回R包装的白名单VO；领域错误由业务异常边界返回code/message及400/404/409。

| 方法与路径 | 权限 | 输入 | 输出 |
|---|---|---|---|
| GET /gbos2/fleet/vehicles | gbos2:vehicle:list | page默认1、pageSize默认20最大200 | rows、total、page、pageSize |
| POST /gbos2/fleet/vehicles | gbos2:vehicle:add | vin、plateNo、energyType | VehicleVo |
| POST /gbos2/fleet/terminals | gbos2:terminal:add | terminalNo、protocolType | TerminalVo |
| POST /gbos2/fleet/bindings | gbos2:terminal:bind | vehicleId、terminalId、startsAt | bindingId |
| GET /gbos2/alarms/{id} | gbos2:alarm:query | 必填报警ID | AlarmVo |
| POST /gbos2/alarms/{id}/handling | gbos2:alarm:handle | expectedVersion、target、reason | 新版本AlarmVo |

报警状态：UNPROCESSED→PROCESSING→HANDLED；UNPROCESSED→IGNORED/FALSE_POSITIVE。所有处置要求原因，eventState不随处置改变；CAS和审计同事务。重复提交旧版本返回冲突，不能产生重复审计。

车辆VIN与终端号的当前独立设计采用租户内唯一。绑定先校验双方范围再锁定终端，检查所有历史区间与新开放区间的交集；不自动替用户解除旧绑定。解绑、变更归属及完整档案更新尚未编码。

接口源码与Service/SQL测试已存在；HTTP真实登录、权限授予、生产MySQL和应用启动尚未验证。其余页面不得通过这些基础接口标记为已完成。

## 前端映射（2026-10-28）

六个业务接口已由frontend/infrastructure层类型化映射并接入三组业务视图，登录沿用认证协议。界面只展示现有BO/VO字段；具体按钮权限、状态和异常交互见[视图映射](前端视图与气泡按钮.md)。18项契约/传输测试及31项合成浏览器检查通过，真实HTTP联调未验证。

## 当前车辆台账增量（2026-10-28）

首批接口表由本节扩展：车辆列表新增keyword/energyType；新增GET车辆详情、PUT版本编辑、DELETE版本删除、POST /vehicles/import和GET /vehicles/export。与原接口合计11个业务端点（按方法+路径）。输入输出、权限、原子性和限制详见[台账实施说明](车辆台账实施说明.md)。V003车辆审计迁移须先应用，测试使用独立H2；真实运行库尚未迁移。

## 按钮对齐增量（2026-10-29）

对 `http://localhost:3008/` 复刻站的按钮盘点后补齐以下端点，见[按钮对照](前端按钮与后端接口对照-3008.md)。与原接口合计 **16 个业务端点**（车辆 7、终端 5、绑定 1、报警 3）。

| 方法与路径 | 权限 | 输入 | 输出 |
|---|---|---|---|
| GET /gbos2/fleet/terminals | gbos2:terminal:list | page默认1、pageSize默认20最大200；keyword（终端号/协议字面子串，最长64）、protocolType（可选） | rows、total、page、pageSize |
| GET /gbos2/fleet/terminals/{id} | gbos2:terminal:query | 必填终端ID | TerminalVo（含version） |
| PUT /gbos2/fleet/terminals/{id} | gbos2:terminal:edit | expectedVersion、terminalNo、protocolType | 新版本TerminalVo |
| DELETE /gbos2/fleet/terminals/{id}?expectedVersion | gbos2:terminal:remove | 必填expectedVersion | 成功R，无返回体 |
| GET /gbos2/alarms | gbos2:alarm:list | page/pageSize；vehicleId、handleState、from/to（ISO-8601 UTC闭区间）；from>to或分页越界返回400 | rows、total、page、pageSize，按startedAt倒序 |

- 终端更新与车辆一致：行锁+版本谓词，CAS成功后写BEFORE/AFTER审计（V004 `gb2_terminal_audit`），同一事务；创建与更新都先trim终端号/协议再落库。
- 终端删除存在绑定历史（含已结束绑定）时返回`TERMINAL_IN_USE`（409），不级联删除绑定事实。
- 报警列表LEFT JOIN车辆回填`plateNo`，跨租户/跨组织不可见；`AlarmVo`因此新增`plateNo`，详情与处置接口同步返回。
- 报警导出仍由前端基于分页结果生成CSV，未新增服务端导出端点。
- 新增权限码不会自动授予，需管理员在角色中显式分配。
- V004迁移须先人工审核并在目标库应用；测试使用独立H2，真实MySQL尚未迁移。
