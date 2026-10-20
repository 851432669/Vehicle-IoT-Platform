# G-BOS独立车联网业务站

最后更新：2026-10-15

TASK-023：[公开首页](http://127.0.0.1:5174/)补齐产品图文菜单、精选轮播、搜索和滚动入场；[车型目录](http://127.0.0.1:5174/vehicles)包含六个官网来源系列及独立详情。图片本地优化并记录[来源](frontend/src/shared/gbos/vehicles/README.md)，乘用车暂预留，型号参数未编造。仅公开产品目录，不查内部车队；[前端路由契约](api/contracts/public-website.md)。

TASK-019已采用柔和界面风；[公开企业介绍](http://127.0.0.1:5174/)参考用户指定威馳騰香港网站，采用同配色视差分区，公开页面无需登录。进入[登录页](http://127.0.0.1:5174/login)后使用独立企业账号与真实图形验证码，转到监控地图；22个路由均适配新主题。[正式界面、来源及验证限制](../../docs/ui-rollout.md)。总台5173采用企业简洁风，并继续只读取汇总指标。

5173总台下属的独立5174业务网站，使用独立Spring Boot后端、MySQL、Redis和全新Vue前端（ADR-012）。TASK-016按用户授权补齐七组21项功能的模拟业务版（ADR-013）：交互地图、行车轨迹、运营管理、统计报表、管理中心、整车数据及真实本地权限管理。所有车辆业务明确显示“模拟数据”；真实设备、规则检测、AI/报告发送未接入。外部G-BOS仍只读。

```text
Web/G-BOS/
├── backend/       # Maven / JDK21；gbos-admin启动，MVC分层
├── frontend/      # Vue3 / TypeScript；app/presentation/application/infrastructure/shared
├── api/
│   ├── contracts/ # 自有接口契约与验证记录
│   └── research/  # 参考站脱敏观察，未观察的接口待补齐
└── scripts/       # 配置生成、构建、启动与本地认证验证
```

## 本地运行
新站前端http://127.0.0.1:5174，后端127.0.0.1:8081；MySQL23306（gbos_dev/gbos_app）、Redis26379。5173/8080现为独立指标总台，数据库13306/Redis16379；通过专用只读凭据读取G-BOS汇总流量，不读业务内容。

从仓库根目录执行（PowerShell）：
```powershell
# 首次生成配置；再次运行保留现有配置，不重置密码。
& .\.local\platform-venv\Scripts\python.exe Web/G-BOS/scripts/prepare.py
# 构建需JDK21、Maven及Node；用本机实际Maven路径。
& Web/G-BOS/scripts/build.ps1 -Maven 'D:\JetBrains\IntelliJ IDEA 2026.2.3\plugins\maven-plugin\lib\maven3\bin\mvn.cmd'
# 分别在两个终端运行；后端启动前自动等待依赖健康。
& Web/G-BOS/scripts/start.ps1 -Component backend
& Web/G-BOS/scripts/start.ps1 -Component frontend
```

Python开发辅助依赖见仓库scripts/requirements-local-dev.txt；新机器创建虚拟环境安装后替换示例解释器路径。构建默认跳过JUnit，真实认证检查需另行执行scripts/verify.py。

初始租户000000、账号admin；当前密码按用户指定本地值更新，仅记录在仓库根`.local/gbos/login.txt`，不要上传或复制进文档。真实配置、私钥与IDEA环境均被.gitignore排除。

## IDEA打开与联调
单独打开 [backend/pom.xml](backend/pom.xml)，建议使用新窗口。Project SDK、Maven导入与运行均选JDK21。首先执行build脚本安装新项目BOM及模块，避免内部BOM被误认为远程依赖。

先运行`start.ps1 -Component dependencies`等待MySQL/Redis健康，再选择生成的G-BOS - Dev（主类org.dromara.GbosApplication、模块gbos-admin、ARGS_FILE缩短命令行），不要与命令行后端重复占用8081。如果IDEA尚未读取生成配置，可先按上述命令启动后端；私有配置位于backend/.idea/runConfigurations，禁止提交。

前端从frontend执行`npm run dev`，/dev-api代理到本项目8081，使用本项目客户端与RSA配置。旧平台Token不用于新站；自己的七组21项功能路由不加载旧动态系统管理菜单。

停止在对应终端Ctrl+C，IDEA使用Stop。本次工具已后台启动新站；切换IDEA之前，从仓库根执行`& Web/G-BOS/scripts/stop.ps1 -Component backend`停止本次打包后端，再选择G-BOS - Dev。前端可用同脚本`-Component frontend`停止；脚本先核对端口和G-BOS命令，拒绝停止其他进程。用`-WhatIf`可预览。

仅停止新站依赖：`docker compose -f Web/G-BOS/backend/dev/compose.yml stop`；保留数据卷，不执行down -v。原平台/旧n8n不由新站脚本停止。

## 模拟功能的使用

登录后从监控中心进入工作台。每个企业首次读取生成六辆车、三天1314个位置点及能耗/充电/报警/机务/故障/整车参数，存入本企业专用模拟状态。刷新只读取状态，不重置编辑；轨迹默认选首次生成日，也可选择前两天；监控中心显示最新保存的模拟位置。

| 分组 | 页面与操作 |
| --- | --- |
| 监控中心 | 地图缩放/拖动、车辆搜索/状态筛选、列表与地图选择、坐标/速度/SOC详情 |
| 历史回放 | 选车/日期、轨迹线、播放/暂停/重置、1/4/8倍、进度拖动 |
| 运营管理 | 报警确认；能耗查询/合计；充电计划新增/修改/删除及模拟开始/完成；机务新增/修改/完成；故障查询 |
| 统计报表 | 定位、里程、报警、车辆；筛选、分页、详情、UTF8 CSV导出 |
| 管理中心 | 车辆、终端、业务人员的模拟增删改；关联校验、重复标识拒绝，终端一对一绑定 |
| 整车数据 | 新能源、动力、底盘、车身模拟参数及单位，按车辆/日期查询 |
| 权限管理 | 真实本地用户、角色、组织增删改；加密密码重置、多角色分配、菜单授权、部门范围；保护当前账号及超级管理员 |

用户/角色/组织不是模拟表：操作会修改本地真实登录配置。模拟司机档案不等于登录账号。给新角色勾选“查看模拟业务”，维护操作再勾选“维护模拟业务”；管理账号/角色/组织须相应权限。角色修改后重新登录。模拟业务只按企业隔离，部门级车辆权限待正式设计。

本地`prepare.py`显式配置`GBOS_DEMO_ENABLED=true`，应用默认false。新数据库初始化包含005；已有开发库升级执行以下命令（幂等、保留状态，不删除数据卷）：

```powershell
& .\.local\platform-venv\Scripts\python.exe Web/G-BOS/scripts/migrate-simulation.py
& .\.local\platform-venv\Scripts\python.exe Web/G-BOS/scripts/verify-simulation.py
# 两站会话/汇总流量回归
& .\.local\platform-venv\Scripts\python.exe Web/G-BOS/scripts/verify-sites.py
```

Leaflet交互地图默认按当前视野加载OSM底图，保留署名；不预下载瓦片。可在本地前端.env中配置`VITE_MAP_TILE_URL`/`VITE_MAP_ATTRIBUTION`，生产地图方案另行确定；断网仍显示模拟点和轨迹。构建、类型、11项后端测试、9项前端测试、70项业务接口和19项两站检查通过；浏览器实际点击/瓦片网络/视觉尚未验证。契约与限制见[模拟业务API](api/contracts/simulation.md)。

## 临时n8n工作流（TASK-017）
七组21项业务菜单之外新增“工作流 → n8n工作流”，地址[工作流入口](http://127.0.0.1:5174/workspace/n8n)。仅本地G-BOS管理员/绑定租户开放：连接检查、选择ZIP→创建并上传、当前账号最近批次及回执、独立打开n8n编排器。上传不等于分析完成，本站不导入旧工作流历史，也没有报告结果回调。

本地配置已显式启用接入、绑定000000，正式执行仍关闭。首次配置可执行：

```powershell
& .\.local\platform-venv\Scripts\python.exe Web/G-BOS/scripts/configure-n8n.py --tenant 000000
# 恢复原服务前：只读检查触发器/待执行数量，不复制数据库。
& .\.local\platform-venv\Scripts\python.exe Web/G-BOS/scripts/audit-n8n-startup.py
# 检查通过后恢复原四个正式容器；不创建回退实例、不删除数据卷。
docker start n8n vcu-parser vcu-report vcu-ingest
# 重启G-BOS自己的后端读取环境；已有8081进程先用stop脚本停止。
& Web/G-BOS/scripts/start.ps1 -Component backend
& .\.local\platform-venv\Scripts\python.exe Web/G-BOS/scripts/verify-n8n.py
```

每批最多150个ZIP、单文件10MiB，本账号归属默认24小时；过期不自动删除原上传服务文件。记录本次用户选择的上传回执，不读取其他企业或原n8n历史。模型/邮件开启前须明确样本、配置效果与执行授权；当前“提交分析”按钮保持禁用。n8n编排器5678使用它原来的登录，G-BOS密码/Token不传递。契约与错误见[n8n接口](api/contracts/n8n.md)，旧链说明见[临时接入](../../docs/integrations/n8n.md)。

## 来源与接口维护
后端派生自已清理RuoYi5.6.2；前端按ADR-012重新编写，仅复用认证协议/纯加密工具。旧前端副本保留在.local/gbos/legacy-frontend，不属于活动源码；新Maven制品gbos-* / 5.6.2-gbos-SNAPSHOT避免同名模块/缓存冲突，Java上游包名保留。MIT许可证分别见backend/LICENSE和frontend/LICENSE，固定来源见 [第三方来源](../../THIRD_PARTY_NOTICES.md)。保留可选框架模块源码，未接入的监控、调度、邮件、第三方认证和旧n8n默认关闭，不把样例模块当作自有车辆能力。

[接口记录](api/README.md)、[平台规划](../../docs/research/gbos/platform-plan.md)、[项目进度](../../docs/progress.md)。总台只接汇总运维指标，当前已实现本地5173指标总台与汇总通道，见 [指标契约](api/contracts/site-metrics.md)，不提供业务数据上报。前端Vite采集仅用于本地开发，生产反向代理与历史监控后续设计。
