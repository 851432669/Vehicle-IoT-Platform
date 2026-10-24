# TASK-030：流量异常粒子与告警视觉

- 状态：已完成。
- 日期：2026-10-23（Asia/Shanghai）。
- 需求：REQ-031追加验收，沿用ADR-015，不改变架构或真实API。
- 用户授权：异常流量时改变特效、粒子和ATTENTION提示，并发挥创意实现。
- 分支：dev，基线5b4046b；未提交/推送。

## 验收

- [x] 响应异常：红色彗星、节点ATTENTION、分段警戒环、缓慢边框呼吸、错误/P95指标高亮。
- [x] 高峰/高延迟：琥珀色提示，按吞吐量增加粒子，高延迟拖尾；新增高延迟模拟场景。
- [x] 地球同步警戒轨道与粒子；明确不是地区故障定位。
- [x] 采样中断熄灭流动并灰化，显示未知而非断言网站离线；恢复后绿色提示持续三个新样本。
- [x] 单站判断避免汇总稀释故障；确认已读不清除异常，条件变化重置已读；切换无异常站点不假报恢复，主页/地球切换保留状态。
- [x] 暂停和减少动态冻结Canvas/边框动效；有文字、图标、键盘可用按钮，深浅色与桌面/手机布局检查通过。
- [x] 模拟数据、规则及象征性粒子边界明确；未访问业务内容、外网或新增生产告警接口。

## 改动文件

- Web/frontend/src/application/services/traffic-alerts.ts：单站条件判断、优先级、已读/恢复状态；observatory.ts允许高延迟场景。
- Web/frontend/src/infrastructure/api/ops/observatory-demo.ts：高延迟合成样本。
- Web/frontend/src/presentation/reference/agent-cockpit/browser/traffic-effects.ts、traffic-main.tsx、GlobeStage.tsx、traffic.css：流量/星环视觉、告警操作和响应式提示栏。
- Web/frontend/scripts/build-agent-cockpit.mjs：有锚点校验的构建适配，保留上游原始src和独立original.html。
- Web/frontend/tests/traffic-alerts.test.ts、observatory.test.ts：7项新增告警测试及场景守恒覆盖。
- README、docs/requirements.md、docs/api.md、docs/traffic-operations.md、docs/progress.md、tasks/current.md及本归档。

## 验证

- vitest run：3个文件、24项测试通过（新增7项）。覆盖五种场景、聚合稀释、单站P95、部分未知、已读/升级、暂停恢复窗口和筛选边界。
- Chrome无头浏览器：36项检查通过，runtime errors=0。实际Canvas红色/琥珀像素、暂停帧一致性、地球同步、已读、站点聚焦、恢复、减少动态、深浅色、1600/1280/768/390布局和沙箱检查；桌面/手机截图人工查看。
- Vue容器导航使用身份/权限fixture验证高延迟场景和已读跨页保持，非真实登录/后端授权回归。首次冷启动导航等待超时，待资源就绪后完整复跑通过。
- npm run build:prod：最终版本通过，包括597KB自包含流量预览和431KB原版预览。
- vue-tsc --noEmit：仍有49项既有错误，与TASK-028基线逐项差异0。独立React源的完整严格类型检查未验证，由esbuild和浏览器验证。
- 文档链接/编号、PowerShell语法和git diff --check通过。未改5174或后端，未重跑其业务测试。

## 边界与后续

演示阈值和粒子不是生产告警/攻击判定或逐请求抓包；已读只保留在当前页面会话，刷新重置。真实采集、告警持久化、生产规则、真实登录/多租户完整回归和部署未验证。地球Canvas不可用沿用旧降级，本轮未重跑。任务转待分配，下一编号TASK-031。
