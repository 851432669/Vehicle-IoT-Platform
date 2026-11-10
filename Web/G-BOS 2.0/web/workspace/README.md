# Atlas · 浅色工作台

独立前端方案，版本2.0.0，基于3008已发布1.0.0。全量业务组件保留。默认模拟模式；本目录无需兄弟项目即可安装、构建和启动。

```powershell
cd E:\Projects\Front2.0\variants\atlas
npm ci
npm run dev
```

访问 http://127.0.0.1:3011/#/index 。生产运行：`npm run build` 后 `npm start`。
Docker：`docker compose up -d --build`，独立容器名，不占3008。
需要接入后端时把服务器变量配置到本目录`.env.local`（参见`.env.example`），不向浏览器暴露私钥。

完整功能目录来自1.0的navTree，新增Ctrl+K功能搜索与顶部业务导航，固定舒适布局。原有功能、模拟行为和未接入实车能力均继承1.0，参见根目录docs。

顶栏按钮/搜索动画来源和许可见 THIRD_PARTY_NOTICES.md；本次验收见根目录 verification/atlas-controls.md。
