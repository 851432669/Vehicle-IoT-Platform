# 流量监控效果预览

最后更新：2026-10-22。REQ-031 / TASK-027、TASK-028。

TASK-028按用户确认将登录主页 `/index` 改为流量语义座舱，`/traffic/globe` 为地球星环子页，服务器/地区/历史/P95先使用模拟数据。现行页面、模型、交互与权限边界见[总台流量工作空间](traffic-operations.md)。以下保留TASK-027原版参考与概念稿说明。

## 保留的原版参考（TASK-027）

原版参考现位于 `/traffic/original`，仍需ops:site:view；TASK-027当时使用的 `/traffic` 已兼容跳转现行流量主页。原版参考仍可返回总台、暂停/继续、切换深浅色、开启视觉设置与全屏，空格暂停、C打开设置、Esc关闭设置。

引入固定上游提交65db66cdfdd6ab5d9b4d0e3429ab9d65135fb9ea的MIT展示源码。Vue主工程不替换，通过opaque-origin沙箱iframe加载独立React预览产物。来源/差异、构建与许可见[适配说明](../Web/frontend/src/presentation/reference/agent-cockpit/README.md)。Go/Wails桥接不提供，所有事件、代码、AI名称、CPU/内存/网络均为演示，不表示真实监听。原版桌面锁屏/壁纸/目录监听设置不挂载，只开放视觉设置。

字体本地内嵌，不依赖Google服务；CSP禁止网络连接，不能读取父页面会话或业务API。消息只在已知iframe与父页面间传有限视觉控制，销毁页面即释放预览上下文。减少动态默认暂停主舞台，隐藏页面暂停。加载超时和全屏失败显示提示。

## 保留的总台布局概念稿

- `/traffic/concept` 保留总台风格概念稿供内部比较；不作为原版复现效果。沿用登录守卫并检查 `ops:site:view`，未授权不显示演示内容。
- 深蓝座舱、三站节点、白名单采集/指标聚合与运行展示。连线表示汇总指标传输，业务请求不经过总台。
- 全部数值为前端合成，包含G-BOS演示指标；Fleet Link与Energy Hub为虚构站点。显著标注模拟，不当作已接入生产站点。
- 选择站点、平稳/高峰/服务异常/采集中断场景；点击节点或站点卡同步筛选指标、趋势与事件。1/5分钟窗口只保留当前会话已收集的样本，不补造历史。
- 暂停演示冻结样本及动效；重置和切换场景清空旧历史。隐藏标签暂停，减少动态偏好禁用粒子和旋转。全屏失败提示，手机在拓扑容器内横向查看，不撑宽整页。

## 数据、API与错误处理

本轮没有新增服务端API、数据库表或后台采集。原 `GET /ops/sites/gbos` 与其权限/字段保持不变，原真实汇总页面保留。演示页不调用它，也不访问5174或任何外部平台。

本地模型见 `Web/frontend/src/infrastructure/api/ops/traffic-demo.ts`：TrafficFrame(tick, collectedAt, sites)，站点字段为id/name/category、2秒requests/bytes/errors、latencyMs、health。application层负责筛选、请求加权平均耗时、2秒速率、最多150个样本和生命周期；UI层负责SVG及图表。无持久化，无业务身份/轨迹/载荷。

服务异常仅注入G-BOS模拟5xx与延迟；采集中断显示无数据，延迟/错误率为“—”，不能推断业务站离线。未知站点选择返回空集合。白名单和租户边界不变，没有新增跨租户数据源。真实流式指标、阈值策略与历史存储需另订契约，本次不声称实现。

## 参考与后续

参考：[AgentCockpit](https://github.com/levywang/AgentCockpit)。默认预览直接复用其MIT Canvas/CSS/React展示源码；概念稿使用自有Vue/SVG。两者均未启动原生Go/Wails程序。

TASK-028已按用户后续确认将地球版用于5173访问来源汇总流量；车辆区域明细仍留在5174权限范围。本轮只有明确标识的合成演示，不上传真实地理明细。
