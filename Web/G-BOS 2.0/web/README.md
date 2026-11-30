# G-BOS 统一网页入口

三个页面源码统一放在本目录；浏览器只使用5175端口。

|地址|页面|
|---|---|
|http://127.0.0.1:5175/|品牌官网，原5175|
|http://127.0.0.1:5175/login|原色Logo登录页|
|http://127.0.0.1:5175/index|工作台，原3011；未登录跳转/login|
|http://127.0.0.1:5175/index#/overview|运营概览|
|http://127.0.0.1:5175/screen|大屏直达；也可从大数据中心→大屏展示进入|

## 启动

```powershell
cd "E:\Projects\IDEA_Projects\P1\Vehicle-IoT-Platform\Web\G-BOS 2.0\web"
npm start
```

本机登录说明位于.local/login.txt（私有文件，不入库）。

本机已安装依赖并完成构建。start使用生产构建，窗口关闭或Ctrl+C停止网页服务。修改源码后，先停止网页，再执行：

```powershell
npm run build
npm start
```

首次迁移到其他电脑：安装Node24.5及以上兼容环境，先npm run setup，再npm run build。修改官网/星环后重新build；npm run dev会刷新两者静态产物并启动同一端口的Next开发服务。

## 目录

- portal：官网和登录，Vue/Vite/GSAP；保留产品合并菜单、公开搜索及独立车型详情；按本次要求删除独立车型目录页。
- workspace：工作台，Next/React；完整保留原功能目录、业务处理器和同源BFF。
- globe：5185对应earth-globe源码、3D资源、许可与独立构建脚本。
- scripts：统一构建、启动，以及本机已有后端的可选启动适配。
- verification：验证记录及截图；.local为被忽略的私有运行配置/日志。

构建时portal和globe产物复制到workspace/public，由唯一Next服务器提供。运行和构建均不依赖原5175、3011、5185服务或其源码目录。

## 登录和后端边界

AI 模型接入默认开放界面中的 HTTPS 厂商预设。部署维护者可在服务器的私有 `web.env` 中用 `GBOS2_AI_ALLOWED_BASE_URLS` 添加明确批准的 HTTPS 基础地址（逗号分隔），用 `GBOS2_AI_OLLAMA_URL` 配置内部 Ollama。用户更换模型端点时需要输入该服务的凭据。共享知识库的上传和删除由具备维保写权限的管理员管理。

官网与工作台共用/api/gbos代理和服务器HttpOnly Cookie，不把Token/登录密钥写入浏览器存储。登录成功后先验证身份，再进入/index；过期返回/login。

本机运行单工程 MVC 后端（回环8084、MySQL23308、Redis26381逻辑库2），实际源码在 P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend。包名已改为com.wisdommotor.gbos，没有执行工作库迁移。该环境中的车辆业务仍是已有模拟/合成数据，不是实车接入。

本机.local/backend-launch.json和backend.jar存在时，npm start会复用已运行后端；未运行则启动该运行包。数据库和Redis容器需已运行。其他电脑须自行准备兼容后端并配置workspace/.env.local（参见.env.example），本机私有配置不随源码分发，也不复制旧站密钥。

星环通过受限iframe装载3D场景。父工作台从同一监控和统计接口读取授权车队，并向指定子窗口发送快照；大屏不再维护另一份18辆车数据。当前仍为模拟事实，不是实车接入。

### 大屏加载（TASK-058）

大屏使用轻量 HTML 外壳和分别带内容指纹的程序、2K WebP 贴图、星表与模型。日间地表绘制后即可操作；云层、夜景、星空和卫星在首帧后补齐。下载和首次绘制期间保留原版 Generating 动画，关键资源失败显示重试，慢网不伪装为加载完成。2K 纹理降低传输与显存占用，极近距离细节较原 4K 有所减少。

iframe 仍只启用 allow-scripts、不持业务会话。CSP 允许本站素材；只有公开 /globe/cache/ 目录配置无凭据 CORS 与长期缓存，业务接口不增加跨源授权。修改后应执行完整统一构建，让 Next 编入最新 manifest；HTML 和 cache 资源一起发布。

浏览器回归在 globe/tests/loading.browser.mjs，覆盖等待层、首帧优先、缓存、沙箱、失败重试和手机尺寸。已有 Playwright 可用 PLAYWRIGHT_MODULE 指定模块；没有时可在完整构建后临时准备测试工具：

```powershell
npm install --prefix globe --no-save --package-lock=false playwright
npm exec --prefix globe -- playwright install chromium
npm run test:browser --prefix globe
```

旧3011及重复源码已按用户清单归档清理；当前唯一Java后端位于同级backend，启动入口见项目根README。


## 本轮界面与功能（TASK-036）

首屏两个行动按钮及车型目录页已删除，乘用车/客车菜单合并。登录使用中文透明表单与边框动画，保留图形验证码和原认证流程。

手机号、邮箱登录入口已准备，但本机尚未配置短信/邮件服务，默认禁用发送及该方式登录并显示说明。接入时需先在兼容后端配置提供商及客户端授权，再启用 workspace/.env.example 中对应 GBOS2 开关；仅打开前端开关不能代替真实服务。

监控地图使用 Leaflet + OpenStreetMap 在线底图，无需申请密钥。浏览器请求本站 /map-tiles/{z}/{x}/{y}.png，由服务器读取固定 OSM 上游，访客无需直连外部瓦片站点。本机地图连接池兼容已有HTTPS_PROXY/NO_PROXY，云端未配置时直连；服务器仍需能访问 OSM；暂不可用时显示提示和重试，不伪造底图。同坐标车辆合并，坐标不做虚假偏移。客户端配置与署名在 workspace/src/components/sites/gbos/map-provider.ts，上游与有界缓存服务在 workspace/src/server/maps/tiles.ts；后续可替换已授权服务，百度与卫星暂未配置。

仅请求当前视口，保留署名和应用来源，不预取区域或离线打包。进程最多8MiB缓存并合并同瓦片请求；生产Nginx另用独立256MiB上限持久卷，遵守上游有效期，无缓存头时默认七天，过期条件校验。地图链路不转发业务Cookie/Authorization，账号和车辆接口不缓存。见[OSM瓦片政策](https://operations.osmfoundation.org/policies/tiles/)。

普通工作台 Generating 动画只在内容/表格内显示，实际等待超过350ms才出现，请求完成即卸载；导航和标签仍可操作。首次认证和独立大屏才允许覆盖整屏。查询/重置使用独立请求版本，同条件重查也准确跟踪等待状态。

个人中心增加头像预览、缩放裁切、保存、资料还原、账号信息与退出登录。头像保存在服务器本地 .local/avatars，以后端确认的租户/用户标识隔离，刷新后保留；正式多实例部署时应替换为共享对象存储。GBOS2_AVATAR_DIR 可覆盖目录，需保留持久卷。现有个人资料/修改密码继续使用原后端接口。

TASK-036曾为独立模拟车队；TASK-037已统一车队与统计来源。历史验证见 [TASK-036](verification/refine036.md)。


## 单屏登录与统一模拟库（TASK-037/038）

登录为紧凑的黑色玻璃表单，固定在一个视口内；手机号/邮箱模式也适配小屏。按钮采用用户提供的Uiverse双箭头/圆形展开动效，文案为“登录”，密码显隐使用眼睛图标。网页登录的图形验证码由BFF服务器签名限定60秒，倒计时只用于提示。过期须点击验证码图片刷新；沿用原验证码答案校验与认证协议。多实例运行时需统一私有 GBOS2_CAPTCHA_SIGNING_KEY；本机单进程默认随机密钥，重启会使旧挑战失效。未修改独立Java后端原有的Redis保存时间。

原7辆合成车保留，通过原业务API增加93辆车及绑定终端，共100辆，分布于中国华东、华南、新加坡、日本、欧洲、北美。历史范围为北京时间2026-10-01至2026-11-05（含首尾36天），每车每天1000条，共3600000条基础样本。16个信号页与温度明细共用这些样本；能耗/运行等按原用途统计为3600份车辆日报，充电表显示识别出的4824段会话，不复制成每份报表都1000条。

基础事实是本机服务器私有文件 .local/simulation-v1，每条80字节，总计288000000字节，另有日汇总清单。它是隔离演示环境的模拟读适配，不是新增生产时序数据库，也没有把360万条灌入MySQL。真实资产、终端与绑定仍由原后端持久化。GBOS2_SIMULATION_ENABLED=true时，白名单读接口经过现有身份、功能权限及可见资产校验，再由控制层→业务服务→文件仓库读取；关闭开关或没有对应组织数据集时回到原后端。私有模拟库不进Git，迁移电脑时需要重新生成或迁移该目录。

明细只异步读取当前页的文件片段；日统计读取预聚合；首次并发清单加载合并。全量导出仍遵守原5000条上限，需要按车/日期筛选。未建模的DBC字段标识“未模拟”，不冒充真实CAN解析结果；未配置报警规则时不凭速度阈值伪造故障/告警。

监控中心与星环使用同一车辆ID、时间、状态、SOC、坐标、里程及运行时长，默认显示11月5日历史快照，界面明确标注日期。概览最近7/30天仍以当前北京时间回推；历史库之外的自然日无样本。地图限制横向重复并按缩放聚合；单击星环锚点聚焦，放大该点、再次点击或选择“进入区域地图”在大屏内部打开地区地图；持续缩小返回地球全景。该流程不改变工作台路由或重载地球，右下角旧的返回监控中心按钮已删除。卫星浮动标签与大屏副标题删除，Logo背景及三个信息面板透明化。

在本机隔离验证环境重建数据（需已有私有验证凭据、运行的兼容后端和统一站点）：

```powershell
node verification/simulation-seed-assets.cjs
python scripts/generate-simulation.py
python verification/verify-simulation.py
```

生成器确定性生成模拟事实，不清理原业务历史，不执行数据库迁移。运行/验证记录见 [TASK-037](verification/refine037.md)。

原后端6条既有报警及处理状态保留。报警页/通知默认覆盖整个模拟期，大屏待办、报警统计与驾驶评分动态读取这些事件，未另造一份报警。

双日历左右月份独立导航；历史回放速度分析提供真实时间/速度坐标和悬停/键盘提示。最新交互验证见 [TASK-038](verification/refine038.md)。


TASK-039：当前仅管理员/非管理员两类身份。管理员打开账号管理会自动加载本企业当前范围内账号，可编辑其他普通账号登录名或重置密码；非管理员只能查看授权车辆/历史/报表/大屏，无权限管理和写入。组织与角色细分暂收起，原记录保留。Test1已调整只读，密码未改，需重新登录。角色配置定义见scripts/account-roles.json，本机通过原生API手动配置，未做自动迁移；新环境须配置两类角色。原生system管理代理不再向浏览器开放，账号接口为/api/accounts。构建和14组真实登录/权限检查通过，[说明与边界](verification/accounts039.md)。


TASK-040：工作台左上角品牌采用React Bits Electric Logo。默认蓝色#3b82f6（/index?logo=blue#/index），另有靛紫#6366f1（/index?logo=indigo#/index），绿色业务主题保持原样。系统减少动态效果或图形能力不足时显示静态品牌。[实现、来源与13秒动画位置建议](verification/electric-logo040.md)。


TASK-041：Logo默认恢复原色，悬停才播放电流；全站采用黑箭头/白描边/淡蓝光圈原生指针，输入框保留文本光标。2.8秒品牌短片预览为/brand/motion-short/index.html，独立视频同目录；未插入登录流程。[验证及Cloudflare启动方法](verification/refine041.md)。


TASK-043：按用户截图绘制紧凑箭头及配套手形（黑实心/浅描边/柔和阴影），按钮使用自绘手形，输入和地图保留语义变化。[成套预览](/brand/pointer-preview.html)，[验证](verification/cursor043.md)。


TASK-054：Java 后端现为单一 Spring Boot 工程。IDEA 打开实际源码根 pom.xml，主类 com.wisdommotor.gbos.GbosApplication；
本机私有运行配置 G-BOS 2.0 - Local 已同步，运行前可执行 scripts/prepare-idea-backend.ps1。
CLI 构建产物为 backend/target/gbos-backend.jar。旧源码备份、旧 JAR 和 Redis DB0 保留回滚；迁移后需重新登录。
详情见 verification/mvc054.md。



TASK-056：Java MVC各层已按业务领域细分，Redis使用逻辑库2，升级后需要重新登录；分包说明在../docs/后端分包说明.md。


TASK-059已发布v0.1.2：HTTPS支持HTTP/2，大屏字体按字重独立指纹缓存，HTML头部预加载关键程序及地表素材。字体先用系统字体呈现，加载后恢复原字形。只优化连接与本站素材，不代表跨境线路获得带宽保证；线上状态见TASK-059记录。
