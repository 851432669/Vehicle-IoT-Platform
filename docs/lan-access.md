# 局域网访问开发网页

最后核对：2026-10-24，TASK-031。

## 当前入口

宿主电脑当前以太网IPv4为10.1.10.11/24。同网络笔记本使用宿主IP，不使用localhost、127.0.0.1或Docker内部地址。地址可能随DHCP变化，重新运行Get-NetIPConfiguration确认。

- 指标总台：http://10.1.10.11:5173/
- 流量模拟大屏：http://10.1.10.11:5173/agent-cockpit/index.html
- G-BOS企业介绍：http://10.1.10.11:5174/
- 两站各自/login登录；总台内业务站按钮按当前浏览器主机名跳转5174。

## 启动

在宿主电脑仓库根目录，数据库/Redis和后端按原有脚本启动；两个前端分别在终端运行：

```powershell
./scripts/start-local-platform.ps1 -Component frontend -Lan
./Web/G-BOS/scripts/start.ps1 -Component frontend -Lan
```

-Lan仅适用于frontend，通过Vite的--host 0.0.0.0启用网卡监听；--strictPort防止端口占用时悄悄换号。没有-Lan时沿用各自Vite配置。2026-10-24用户已将总台vite.config.ts的host改成0.0.0.0，此修改和其备份保留；G-BOS默认配置仍绑定127.0.0.1，-Lan显式覆盖。前端代码未打包到Docker。

需要登录功能时，在另外两个终端启动后端（已有本地配置及JAR）：

```powershell
./scripts/start-local-platform.ps1 -Component dependencies
./scripts/start-local-platform.ps1 -Component backend
./Web/G-BOS/scripts/start.ps1 -Component backend
```

G-BOS后端脚本会等待自身数据库/Redis健康；总台先等待dependencies成功。后端就绪后再刷新网页。前台启动的进程可用各自终端Ctrl+C停止；本轮后台启动的进程已登记至各站.local进程记录，可用原stop脚本停止网页/后端。

## 端口与代理

| 服务 | 宿主监听 | 笔记本是否直连 |
| --- | --- | --- |
| 总台前端5173 | 0.0.0.0（LAN模式） | 是 |
| G-BOS前端5174 | 0.0.0.0（LAN模式） | 是 |
| 总台后端8080 / G-BOS后端8081 | 127.0.0.1 | 否，由各站前端/dev-api代理 |
| Docker MySQL13306 / 23306 | 127.0.0.1 | 否 |
| Docker Redis16379 / 26379 | 127.0.0.1 | 否 |

两站各自通过同源/dev-api代理至宿主回环后端，因此笔记本无需访问数据库或后端端口，不需改API地址为笔记本的localhost，也不需为此放开CORS。Docker端口绑定保持原样。

## 无法连接时

先确认宿主监听存在，再从笔记本PowerShell运行：

```powershell
Test-NetConnection 10.1.10.11 -Port 5173
Test-NetConnection 10.1.10.11 -Port 5174
```

Ping只验证ICMP，不能证明TCP端口开放。如果TcpTestSucceeded为False，检查服务启动、宿主IP变化、VPN路由、访客Wi-Fi/AP客户端隔离、不同VLAN或网络侧访问策略。如果HTML可打开但登录失败，检查对应后端启动和/dev-api/auth/code代理响应。

核查时Windows Domain/Private/Public防火墙配置均为关闭，未更改防火墙或网络类别。以后如果启用防火墙，按实际网络配置仅允许需要的来源网段访问TCP5173/5174；无需开放项目数据库/Redis，也不需要路由器公网端口映射。本说明用于局域网开发演示，域名/HTTPS/生产反向代理另行部署。

宿主通过自己的局域网IP检查，不等于另一笔记本已验证；远端笔记本实际TCP与浏览器结果需要人工确认。
