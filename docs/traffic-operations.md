# 总台流量座舱与地球星环

最后更新：2026-10-22。REQ-031 / TASK-028 / ADR-015。

## 页面和使用

- 5173公开介绍 `/` 保留；登录后 `/index` 为流量总览，保留原版飞轮、光纤和数据彗星，采用深海蓝、青色、薄荷绿。`/traffic` 兼容跳转主页。
- 顶部“地球星环”进入 `/traffic/globe`，显示访问来源地区的模拟汇总；不是车辆地图。两页保持站点、场景、窗口和暂停状态，同一会话使用同一数据快照。
- 原真实累计指标及授权管理入口保留在 `/metrics`；`/traffic/original` 保留TASK-027黑绿原版，`/traffic/concept`保留概念稿。
- 原静态演示地址 `/agent-cockpit/index.html` 现在提供流量版；加 `?view=globe` 直接预览地球版。原版静态参考移到 `/agent-cockpit/original.html`。这几个静态产物仅含可公开的模拟数据，登录入口仍受守卫和ops:site:view检查。
- 站点可选择G-BOS、Fleet Link、Energy Hub、企业官网；后三个为虚构，G-BOS数值也为模拟。场景包含平稳/访问高峰/站点异常/采集中断；异常注入G-BOS，不影响其他站点的模拟错误率。
- 历史窗口为近5/15/60分钟的合成分钟样本。标题指标为最近2秒模拟采样；不会把2秒窗口的请求数误标为一小时总量。每两秒刷新，暂停冻结样本和动效；隐藏标签停止采样，减少动态偏好保持球体/星环/飞轮静态，指标可继续更新。
- 地球可拖动旋转、滚轮或按钮缩放、自转切换、重置视角；点击地区列表或球上节点聚焦位置和区域请求速率。地区选择只影响区域详情/视角，P95仍明确标为站点筛选指标。

## 信息与模型

底部五面板：运维事件、请求吞吐历史、响应质量、站点状态、服务器性能。服务器包含CPU/内存/磁盘百分比、磁盘读写和网络入出速率；站点与服务器为多对一关系，按筛选展示关联服务器，共享主机指标不是某站点独占消耗。

本地基础模型在Web/frontend/src/infrastructure/api/ops/observatory-demo.ts，纯状态与聚合在application/services/observatory.ts：

- ObservationSnapshot：tick、at、scenario、sites、hosts。
- 站点：id/name/label/hostId、2秒requests/responseBytes/errors、非累计latency histogram、health、各地区请求数。
- 服务器：id/name/location、cpu/memory/disk、diskReadMB/diskWriteMB/netInMB/netOutMB。所有值为模拟，不读取机器性能。
- 地区：六个预设区域及展示锚点；请求数严格分配，地区合计等于筛选站点合计。不采集访客IP，不推断真实地理位置。
- P95：先合并同单位直方图桶计数，再求95百分位桶上界，不平均各站P95。平均耗时同样为桶上界加权估算，UI/提示注明估算。响应字节速率不是实际网卡带宽。
- ObservatorySession：站点/窗口/场景/暂停/隐藏状态；有界合成历史（最多61个分钟端点），拒绝未知站点/窗口/场景。采集中断时耗时/P95/错误率/主机数值为未知，不推断业务网站离线。

这是测试展示模型，不是生产API/数据库表设计。真实地区来源、服务端直方图、历史持久化和主机采集策略仍待确认，没有新增实际采集接口。

## 渲染与边界

总台主工程继续Vue，独立展示仍使用TASK-027的opaque-origin iframe。traffic-main.tsx适配器使用纯application状态，MainStage原算法通过构建阶段的限定替换适配配色/文案/请求量粒子密度；保留原始文件与独立参考产物。地球为自有Canvas球面投影与星环，不新增WebGL/地图SDK依赖。

沙箱仅allow-scripts；预览CSP禁止网络连接，字体与地形内嵌；不读取父页面会话/本机文件。父子消息只允许已知iframe的展示状态、主页/星环/管理导航与全屏命令，不传Token或业务数据。离页销毁上下文，移除消息/事件监听和计时器。Canvas不可用时地区列表和数据仍可用。

原GET /ops/sites/gbos在旧真实指标视图继续使用，服务端白名单不变；5174源码/后端/数据库/Redis/会话不变。没有调用车辆、n8n、AI或报告接口。

## 地图来源

陆地轮廓采用[Natural Earth公开领域数据](https://www.naturalearthdata.com/about/terms-of-use/)，原始仓库固定提交ca96624a56bd078437bca8184e78163e5039ad19的ne_110m_land.geojson。仅使用陆地形状，不绘制国家边界。Web/frontend/src/shared/assets/maps/source.json记录URL/日期/SHA256；earth-land.json为坐标精简版，earth-dots.json为2度纬度网格经陆地内点判定生成的显示点。UI保留Natural Earth署名，无运行时地图请求。

构建沿用npm ci、npm run dev、npm run build:prod；参考构建脚本同时输出流量版index.html和原版original.html及许可证。生成目录public/agent-cockpit被忽略，不能当作唯一源码。
