# TASK-016：G-BOS功能清单的模拟业务版

最后更新：2026-10-14
状态：已完成（本地模拟业务及真实权限管理范围）。REQ-025/026，ADR-013。

## 目标与范围
按用户明确授权合成测试数据，完善监控地图、历史轨迹，运营报警/能耗/充电/机务/故障，定位/里程/报警/车辆报表，车辆/终端/人员，新能源/动力/底盘/车身及用户/角色/组织，共七组21项。5174保持独立新界面/后端/数据库/Redis/会话，5173只读汇总流量。外部G-BOS始终只读，未向设备或外部平台发写请求。

## 验收清单
- [x] 21项自身产品路由与菜单按七组组织，不加载RuoYi布局/动态管理菜单。
- [x] 持久化模拟数据、明确模拟标识、可信登录租户与后端读写权限；三天六车1314位置点。
- [x] Leaflet地图/轨迹播放控制，告警/机务/充电模拟状态；能耗/故障/充电查询及四项筛选分页CSV报表。
- [x] 模拟车辆/终端/业务人员/机务/充电CRUD、关联和数值/枚举/日期校验；终端一对一双向绑定。
- [x] 全新真实用户/多角色/组织管理、权限授权/部门范围/加密密码重置；实际只读/写权限与跨企业拒绝验证。
- [x] 相关构建/类型/业务/隔离/权限/日志秘密验证、测试数据清理及文档同步，保留总台仅汇总指标边界。

## 改动文件
- 后端：gbos-admin/src/main/java/org/dromara/web/simulation下Controller、Service/Seed、Mapper、domain/bo/vo；application.yml条件开关；dev/sql/005-simulation.sql。gbos-common-satoken的SaTokenExceptionHandler停止记录含Token的异常消息。
- 前端：src/presentation/gbos/FleetConsole.vue、FleetMap.vue；application/gbos/simulation.ts；shared/gbos/catalog.ts、fleet.css；app/gbos/router.ts、main.ts；infrastructure/gbos/auth.ts；Login.vue；package.json/package-lock.json引入Leaflet和类型。
- 测试/运行：后端SimulationServiceTest、AuthenticationLoggingTest；前端simulation.test.ts、auth-live.test.ts；scripts/verify-simulation.py、migrate-simulation.py、prepare.py。
- 文档：G-BOS/README及API目录/模拟契约/真实接入待办、G-BOS两级规则；根README、THIRD_PARTY_NOTICES及architecture、requirements、decisions、api、roadmap、web-architecture、platform-plan、progress和任务归档。
- 私有本地配置/IDEA demo开关在忽略目录；未输出密码/密钥/Token。总台代码未修改。

## 验证
| 命令/检查 | 结果与范围 |
| --- | --- |
| Maven -o -B -ntp -pl gbos-admin -am -Dtest=SimulationServiceTest,AuthenticationLoggingTest,SiteTrafficTest,PlatformConfigurationTest -Dsurefire.failIfNoSpecifiedTests=false -DskipTests=false package | Java21构建成功，11测试、0失败/错误/跳过；关联/非法值/隔离/计算及日志/指标基础 |
| npm run typecheck / npm run build:prod | 通过；187模块，实际活动前端 |
| GBOS_LIVE_TEST=1 npm test | 9测试通过；实际新认证客户端、模拟CRUD/加密PUT/分页信封、缓存跨账号过期响应、CSV/筛选/菜单 |
| Python verify-simulation.py | 70项通过；实际模拟持久化/跨租户/状态/CRUD及真实权限账号/角色/组织/密码 |
| Python verify-sites.py | 19项通过；两站运行、会话隔离、真实前端/API计数、汇总白名单和凭据只读/写分离 |
| migrate-simulation.py / Python语法 / 82相关文件私有值扫描 | 通过；已有库升级保留状态/授权，无私有值入库 |
| 测试数据清理 | 临时企业/模拟状态/真实账号/角色/组织及前端CRUD记录均已清理；不删除用户数据卷 |
| Markdown链接/编号与PowerShell语法 | 最终同步检查通过，详见progress |

## 实施限制与后续
浏览器点击/视觉/瓦片网络未验证，不能把API回归称为浏览器验收。地图默认开发OSM，可配置底图/署名，生产方案待确认。合成三天数据按首次生成日持久化，刷新不重置编辑、不自动滚动；监控展示最新保存的模拟位置。模拟JSON更新为开发单实例方案，租户内车辆/司机细分权限、实车协议/单位、规模/性能及高并发存储仍待设计。真实设备控制、规则自动检测、AI/周期报告发送和外部G-BOS接口采集未完成。

## 交接
使用说明见[运行与功能](../../Web/G-BOS/README.md)，API见[模拟契约](../../Web/G-BOS/api/contracts/simulation.md)。两站保持运行；TASK-017待分配，TASK-012参考API调研继续保留。Git main无提交，未暂存、提交或推送。
