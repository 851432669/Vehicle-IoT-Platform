# 两站前端回归方法

TASK-038 / 2026-10-24。测试使用合成身份和响应，不需要后端账号或业务写入。浏览器fixture不能证明后端真实多租户授权。

1. 在两个前端各运行npm ci；在Web/frontend运行npm run build:prod，生成参考大屏与auto-import声明。
2. 各自运行npx vitest run、npx vue-tsc --noEmit、npm run build:prod。G-BOS也提供npm test及npm run typecheck。总台当前有49项已记录历史类型错误，结果须明确报告失败。
3. 两个终端启动隔离服务，避免占用既有5173/5174：

```powershell
# Web/frontend
npx vite --host 127.0.0.1 --port 5183 --strictPort
# Web/G-BOS/frontend（另一终端）
npx vite --host 127.0.0.1 --port 5184 --strictPort
```

4. 在仓库根执行node scripts/qa/platform-review.cjs。需可加载的Playwright与Chrome/Chromium。可使用本机已有模块，不往业务package.json加浏览器依赖：

```powershell
$env:PLAYWRIGHT_MODULE = '<本机Playwright模块绝对路径>'
$env:CHROME_PATH = '<本机Chrome可执行文件绝对路径>'
node scripts/qa/platform-review.cjs
```

QA_TOTAL_URL、QA_GBOS_URL可覆盖本地测试地址；脚本会拦截/dev-api，不填客户/生产地址。不输入真实账号、Token或客户数据。QA_OUTPUT默认.local/qa-platform，保存逐项JSON及390px截图；失败返回非0。20项断言覆盖车辆详情和指标恢复/授权/陈旧状态，需另行跑既有大屏回归及单元测试。

auth-live默认跳过；启用前另行准备隔离后端、测试账号和数据清理，它会创建/修改/删除人员测试档案。当前审查未启用。完整结果见[审查记录](reviews/TASK-038.md)。

## TASK-039旧组件回归

2026-10-26起总台历史49项类型错误已修复，当前候选两站类型0错误；上文历史失败描述保留作前序记录，实际状态见[TASK-039](reviews/TASK-039.md)。

在上述5183服务启动后，用相同PLAYWRIGHT_MODULE/CHROME_PATH运行node scripts/qa/typecheck-regression.cjs；输出目录可用QA_OUTPUT覆盖。测试通过Vite加载Web/frontend/tests/browser/legacy-harness.js来挂载真实旧组件，29项断言；API全部拦截为合成fixture，批量删除只验证拦截到的URL，不访问真实服务。该helper不是产品路由，不能连接客户/生产地址。

单元测试可用vitest run --maxWorkers=1避免同机冷启动资源竞争；保留原超时和全部断言，auth-live仍按既有配置跳过。Canvas像素测试曾首轮失败、独立复跑通过，需保留日志并继续治理时序敏感，不应仅增加固定sleep或反复重试冒充修复。

## 流量大屏36项回归

运行node scripts/qa/observatory-alerts.cjs（同样使用5183、PLAYWRIGHT_MODULE、CHROME_PATH与QA_OUTPUT）。此脚本从TASK-030本机验收固化；FrameLocator等待iframe，Canvas像素采样先等字体与两次绘制帧，保留红色/琥珀、暂停、断流/恢复、筛选、移动/浅色/减少动态和沙箱断言。TASK-039两轮连续通过，初始脚本的失败保留在审查记录；测试就绪修复不改变生产动画/粒子或降低断言。
