# TASK-028：地球星环与流量监控主页

- 状态：已完成。
- 日期：2026-10-22（Asia/Shanghai）。
- 需求/决策：REQ-031 / ADR-015。
- 确认来源：用户要求先实现地球星环子页，再优化保持原版UI的总台主页信息/配色，改为网站流量语义；服务器性能、地区、历史窗口和P95先模拟。
- 分支：dev，基线b99ed97，保留TASK-027未提交改动，无提交/推送。
- 契约：[总台流量工作空间](../../docs/traffic-operations.md)。

## 验收

- [x] 检查Git/项目规则及现有模拟/真实指标，保留用户已有改动。
- [x] 地球星环/traffic/globe：本地陆地轮廓/点阵、星环/流量弧线、地区选择/聚焦、拖动/缩放、自转/重置及无Canvas降级。
- [x] 登录主页/index：保留原飞轮/光纤/彗星，改为站点流量语义和青蓝/薄荷配色，粒子密度与模拟请求量联动。底部改为五个运维面板。
- [x] 服务器CPU/内存/磁盘/IO/网络、地区、5/15/60分钟历史、P95均明确模拟；地区合计与站点数值一致，P95按合并直方图而非均值计算；关联共享服务器独立展示。
- [x] 两页切换保留站点/场景/窗口/暂停及同一快照；深浅色、全屏、减少动态、隐藏暂停、匿名/无权限检查；断流为未知，不显示正常或误报业务网站离线。
- [x] /metrics保留真实累计指标/管理，/traffic/original保留原版，/traffic/concept保留概念；公开SaaS介绍与5174不变。
- [x] 不新增真实采集API、不访问父页面凭据、访客IP、车辆或工作流内容；无运行时外网资产或地图请求；许可/数据来源归档。
- [x] 相关测试/生产构建/文档完成，当前任务转待分配。

## 改动文件

- infrastructure/api/ops/observatory-demo.ts：合成站点、服务器与地区模型。
- application/services/observatory.ts、tests/observatory.test.ts：同源状态、历史、直方图聚合与9项新增测试；shared/utils/globe.ts球面投影和弧线。
- presentation/reference/agent-cockpit/browser/GlobeStage.tsx、traffic-main.tsx、traffic-config.ts、traffic.css：地球与流量展示适配；scripts/build-agent-cockpit.mjs分别构建流量版及原版，不修改原MainStage源文件。
- TrafficWorkspace.vue、router、CorporateShell、OriginalTraffic.vue、Traffic.vue、TrafficPreview.vue与traffic-preview.png：主页/子页/保留入口及演示截图。
- shared/assets/maps/earth-land.json、earth-dots.json、source.json：Natural Earth固定公共领域来源及显示坐标。
- README、THIRD_PARTY_NOTICES、architecture、requirements、decisions、api、development、traffic-observatory、traffic-operations、progress、current、本归档及reference说明。

以上源码均位于Web/frontend；前端仍遵循五层，未修改backend或Web/G-BOS。

## 验证

- vitest run：17项通过（9项新增+8项既有）。包含计数守恒、P95合并、站点/服务器筛选、空数据/未知标识、暂停/隐藏、订阅释放、球面投影/退化弧线。
- Chrome浏览器：71项通过、runtime errors=0。涵盖主页/地球路由与快照保留、Canvas动态/暂停、区域键盘操作、缩放/拖动/重置、异常/断流/恢复、主机筛选、历史窗口、深浅色、全屏、1600/1280/768/390布局、沙箱凭据隔离、无外网/业务访问、原指标和原版保留、匿名/无权限/公开介绍。截图人工查看。
- 单独模拟Canvas不可用：降级提示和6个地区按钮仍可用，runtime errors=0。
- npm run build:prod通过，包括586KB自包含流量HTML、431KB原版HTML、Vue生产构建及许可复制。
- vue-tsc --noEmit未通过：49项历史错误，与TASK-027逐项比较差异0；新增Vue/纯TS文件无报错。独立React展示源由esbuild和浏览器验证，完整严格React类型检查未验证。
- 文档链接/需求/决策编号、git diff --check通过。运行服务仅为5173前端演示，不宣称已验证生产采集或实际登录。

## 剩余事项

全部为合成数据，历史不是服务端存储，P95/均值是模拟直方图桶估算，星环不是实际网络路由。浏览器认证/权限为fixture，本轮真实登录、后端授权、多租户和生产部署未验证。真实采集器、地区来源、直方图与历史持久化另行确认。下一任务从TASK-029递增。
