# G-BOS 前端复刻

基于 JCodesMore/ai-website-cloner-template，保留原站 hash 路由。当前唯一预览地址：

http://127.0.0.1:3008/#/index

## 运行与更新

在 PowerShell 中执行：

~~~powershell
Set-Location "E:\Projects\IDEA_Projects\P1\gbos-website-clone"
docker compose up -d --build --wait app
~~~

源码修改后执行同一命令更新。Compose 只包含一个 app 服务，不再启动3009开发容器。容器名 gbos-website-clone-web，只绑定127.0.0.1:3008。

~~~powershell
docker compose ps
docker compose logs --tail 100 app
docker compose stop app
~~~

## 数据与页面

使用模拟车辆、组织、统计、轨迹与管理记录。新增编辑、设置等数据保存在当前浏览器的本地存储；不需要真实账号，不连接生产设备。

覆盖监控、历史回放、照片/录像/消息、运营管理、统计报表、管理中心、整车数据、权限管理与个人设置。具体原站结构见 docs/research/gbos/page-structures.md。已测试项目及尚存差异见 docs/research/gbos/ 下的验收记录。

真实定位、设备视频与终端协议暂不在本轮接入范围，使用模拟状态。界面按原站逐页对照；未验证的页面状态不宣称像素一致。

## 工程

- 页面组件：src/components/sites/gbos/
- 样式：src/app/globals.css
- 原站静态资源：public/sites/gbos/
- 类型检查：npm run typecheck
- 代码检查：npm run lint
- 生产构建：npm run build

Node.js要求24+。不要在用户主目录直接运行npm命令；需要先进入上面的项目目录。请勿与Docker容器同时占用3008端口。
