# 本地已编码接口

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
