# G-BOS模拟业务契约

最后更新：2026-10-14。REQ-025/026，ADR-013，TASK-016。

模式simulation，业务页始终显示“模拟数据”，无实车接口。开发配置GBOS_DEMO_ENABLED=true显式启用，默认关闭；专用gbos_simulation_state表存租户JSON状态，不污染真实车辆/用户表。租户由LoginHelper登录身份获取，不接收客户端tenantId。模拟数据为合成标识SIM-、演示坐标、固定规则的三天记录；位置WGS84经纬度、km/h、km、kWh、V/A/℃、时间Asia/Shanghai定义仅用于本模拟契约，真实车端字段待确认。

- GET /gbos/simulation：返回mode/generatedAt及车辆、位置、告警、能耗、充电、机务、故障、终端、业务人员和整车数据数组；gbos:simulation:read权限。
- POST /gbos/simulation/{vehicles|terminals|personnel|maintenance|charging}：创建模拟记录，服务器生成ID并验证关联、字段/范围/唯一性；gbos:simulation:write权限。
- PUT /gbos/simulation/{resource}/{id}：修改所属租户的模拟记录；同写权限。
- DELETE /gbos/simulation/{resource}/{id}：删除所属租户的模拟记录；有业务关联则拒绝，避免悬空引用。
- POST /gbos/simulation/actions：ackAlarm确认、finishMaintenance完成模拟维修，startCharging/finishCharging推进模拟充电状态（待充电→充电中→已完成）；验证所属记录与状态。
- 所有业务写入持久化；未知资源/动作、空必填、非法字段、关联不存在/重复标识、其他租户ID返回业务失败；禁止访问不存在租户资源，不返回他租户内容。
- 统计报表从本租户模拟记录生成；前端对可读记录按车辆/日期/状态筛选分页/导出UTF8 CSV，不导出认证秘密。CSV文本防公式注入。

权限管理使用实际/system/user、/system/role、/system/dept契约与各自权限（list/query/add/edit/remove），密码请求加密、角色与组织归属由原服务验证。创建的账号为真实本地账号，业务人员是模拟司机/机务档案，两者分开。新增模拟读/写菜单权限910001/910002，仅安装在G-BOS库，不授权总台读业务。

车辆、终端、业务人员、充电及机务的模拟字段和表单定义见shared/gbos/catalog.ts；实际设备接入、规则阈值、物理控制、AI及发送不因演示数据被实现。外部G-BOS继续只读。

## 字段、状态和实施限制
车辆SOC 0..100、里程/费用/电量非负；状态限定为各资源枚举。日期YYYY-MM-DD；充电时间YYYY-MM-DD HH:mm，结束不早于开始，开始日期匹配date，结束SOC不低于开始SOC；完成需结束时间。durationMinutes由时间差生成。车辆/终端一对一反向关联同步保存，已有绑定需先解除；删除带关联记录返回业务失败，不级联删除历史。

写接口仅接收catalog中可编辑字段，拒绝tenantId/id、嵌套对象、null和超长值；单个可编辑资源最多200条。失败沿用R.code（通常500，权限403、未登录401），HTTP状态不单独代表成功。模拟读权限覆盖本租户全部合成业务，尚无部门/司机级模拟数据权限；用户、角色、组织采用已有部门数据范围。业务JSON状态为开发演示用单实例同步更新，不是正式高并发车辆存储设计。

三天数据按首次生成日期持久化，刷新只重新读取，不自动重置人工编辑或随日期滚动生成。定位记录distanceKm是当日累计值，定位报表不相加；里程/能耗按每车每天记录合计。不会从合成告警推断真实阈值或诊断。充电开始/完成只改本地模拟状态，无设备控制。

真实权限接口补充：PUT /system/user/resetPwd使用加密请求和system:user:resetPwd；角色菜单编辑后重新登录，PUT /system/role/dataScope维护既有部门范围。UI保护当前用户及超级管理员，服务仍进行自身权限/数据范围校验。

验证：TASK-016后端11项专项测试、前端9项测试（含实际新客户端登录/模拟读写/加密PUT/分页信封）、70项实际业务与权限检查、19项两站隔离/指标检查。临时租户/账号/角色/组织/业务记录已清理。构建/typecheck通过；浏览器点击、地图瓦片网络及视觉未验证。

权限界面支持多角色勾选、编辑角色自定义部门范围；新角色先保存再编辑自定义部门。认证失败日志仅记录通用失败，不记录Token或异常原文（专项回归通过）。
