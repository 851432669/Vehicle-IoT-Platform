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
