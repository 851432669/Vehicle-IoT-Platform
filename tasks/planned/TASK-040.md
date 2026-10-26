# TASK-040：ZCode A下一轮任务

- 状态：待开始。
- 分配日期：2026-10-26（Asia/Shanghai）。
- Issue：[#13](https://github.com/851432669/Vehicle-IoT-Platform/issues/13)；分支：dev-a/feat/13-playback-time-window。
- 基线：TASK-039合并后e88e6db已通过前端离线门禁；开工时以最新origin/dev（含本次分配记录）为准。

TASK-040 / ZCode A：G-BOS历史回放时间区间与有效轨迹摘要

TASK-039已经解除前端离线类型门禁：两站类型0错误、75项单测通过/1项既有在线认证跳过、85项合成浏览器检查通过。本任务待开始，不在已合并的车辆总览分支继续开发。

从最新origin/dev新建dev-a/feat/13-playback-time-window；同机A使用独立.local/worktrees/zcode-a，开工前确认无未提交改动。遵守AGENTS与ADR-018，不争抢共享进度/版本文件。

范围：Web/G-BOS/frontend历史回放，在现有日期/车辆选择上增加同一天起止时间筛选，按现有带偏移time解析时刻；明确展示本轮演示回放时区，跨日/生产时区方案不在范围。仅从当前可读租户GET /gbos/simulation快照派生，不新增API/数据库/权限，不更改公开企业介绍和总台。

验收：两端点包含；未填写时沿用整日；起止颠倒/非法时间提示且禁止播放；按时刻稳定排序，不修改原快照；无效时刻/无效WGS84坐标不进有效轨迹。展示有效点数/首末时间/时间跨度和空态，不把当日累计distanceKm求和当里程。日期/车辆/区间/快照/账号变化重置播放游标与播放状态，防越界和旧租户残留；保留车辆详情入口和原监控选择。

实现边界：application/gbos新增纯回放选择器与测试；FleetConsole.vue只接线/增加对应控件，必要时新presentation/gbos/playback组件；不改后端、认证协议、地图投影或模拟数据生成口径。

测试覆盖边界、无序/空/非法点、区间错误、快照/权限失效；G-BOS类型0错误、相关测试/构建通过，桌面/390px浏览器验证。用户/车辆信息保持模拟标识，未知字段显示—。记录tasks/records/TASK-040.md并提PR到dev，Codex审查；不得自合/直推dev/master/修改VERSION、CHANGELOG、docs/releases。


提交前记录实际命令、结果、改动文件及未验证范围；开发者仅更新自己的tasks/records记录，由协调者维护共享进度和版本。
