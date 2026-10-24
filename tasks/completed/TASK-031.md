# TASK-031：两站局域网访问

- 状态：已完成（宿主配置与自检；远端笔记本访问待人工验证）。
- 日期：2026-10-24（Asia/Shanghai）。
- 用户目标：另一台能ping通宿主网络的笔记本访问当前网页，核对Docker端口范围。
- 分支/基线：dev / 5b4046b；保留TASK-030未提交成果、用户vite.config.ts的host变更和vite.config.ts.bak。未提交/推送。

## 验收与结果

- [x] 核对监听、Docker映射、IP及Windows防火墙。起初只有总台Docker数据库/Redis运行，5173/5174/8080/8081均未监听；G-BOS依赖与网页未启动。
- [x] 两个前端启动脚本增加显式-Lan，仅允许frontend，使用--host 0.0.0.0 --strictPort。
- [x] 两站前后端及G-BOS数据库/Redis已启动，前端监听0.0.0.0:5173/5174；后端8080/8081及四个Docker依赖宿主端口均保持127.0.0.1。
- [x] 修正总台公开介绍/指标管理页的G-BOS按钮，使用当前浏览器主机的5174端口，避免笔记本跳回自己的127.0.0.1。
- [x] 宿主IP10.1.10.11的两站首页、登录页和/dev-api/auth/code共6个HTTP检查成功；验证码API均code=200且包含验证码。
- [x] Chrome检查LAN地址下两站页面渲染、总台跨站按钮、验证码加载，无runtime errors；使用真实本机后端验证码接口，没有提交登录或修改业务数据。
- [x] 文档链接、编号、PowerShell语法及本次diff空白检查通过。

## 改动与运行记录

- scripts/start-local-platform.ps1、Web/G-BOS/scripts/start.ps1：可选局域网前端启动。
- Web/frontend/src/shared/config/site-links.ts、presentation/views/saas/Portal.vue和Dashboard.vue：基于浏览器访问主机的业务站入口。
- docs/lan-access.md、docs/development.md、docs/progress.md、tasks/current.md及本归档：启动、端口边界与排障。
- 运行日志和进程记录位于忽略的.local/lan-access，活跃服务PID也登记至各站.local的processes.json，旧记录已备份。后台helper窗口隐藏，原stop脚本可停止前后端。未打印/提交运行凭据。

当前IP与监听/HTTP结果见[局域网说明](../../docs/lan-access.md)。Windows防火墙核查时三个配置均关闭，本轮未改防火墙、网络类别、Docker绑定或NAT。

## 验证范围与剩余事项

访问测试由宿主通过自己的LAN IP完成，不能证明另一笔记本已连通。笔记本打开5173/5174并执行Test-NetConnection仍待人工验证；若失败，检查网络隔离、VLAN/VPN或路由策略。跨设备真实账号登录/业务完整回归未验证。此次仅启动参数与入口链接修改，未重跑全量生产构建或业务测试；TASK-030的历史验证保留原日期。

域名/HTTPS/生产代理另行部署。若DHCP改变宿主IP，需使用新IP访问。后续编号TASK-032。
