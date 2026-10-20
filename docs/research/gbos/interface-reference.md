# 新G-BOS界面参考与落实

最后更新：2026-10-14。TASK-014纠正之前整套RuoYi前端复用，重建独立产品界面。

| 参考 | 官方依据 | 自有界面落实 | 实现边界 |
| --- | --- | --- | --- |
| Traccar | [Web项目说明](https://github.com/traccar/traccar-web)、[官方界面改进](https://www.traccar.org/blog/traccar-5-2/)、[围栏](https://www.traccar.org/geofences/) | 车辆筛选列表、地图区域、详情面板；轨迹日期/回放时间轴，独立围栏入口 | 底图/车辆位置/回放数据未接入，示意画布明确标识，不伪造位置 |
| ThingsBoard | [仪表盘官方指南](https://thingsboard.io/docs/user-guide/dashboards/) | 设备选择、全局时间窗、指标组件网格；可增删展示组件并按企业账号保存本地偏好；独立规则/告警入口 | 遥测空态、规则结构示意，未执行阈值判断或规则引擎 |
| Fleetbase | [Fleet-Ops地图工作区](https://docs.fleetbase.io/guides/fleet-ops/dashboard/)、[车辆](https://docs.fleetbase.io/guides/fleet-ops/vehicles/) | 以车辆/车队操作为中心的实时空间工作区，与车辆详情联动，功能导航聚焦车联网 | 未复制调度/订单模块、没有引入Fleetbase源码；实际追踪协议后续补齐 |

新增自身官网/企业登录/车联网工作区，不加载旧Navbar、Sidebar、标签页、管理菜单、demo、RuoYi插件/store/路由。源码仍五层：app/gbos、presentation/gbos、application/gbos、infrastructure/gbos、shared/gbos。旧副本已移入忽略的.local/gbos/legacy-frontend，不属于新站src或活动构建；纯认证加密工具沿用已有协议，后端验证码与密码权限基础复用。

本次阅读公开资料，不声称登录上述产品或复刻完整功能。外部G-BOS只读调研继续增量记录。网站入口与功能组织已重建；真实数据接入、地图服务、规则、AI、报告还需真实契约与验证。
