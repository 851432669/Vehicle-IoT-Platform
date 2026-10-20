# TASK-019：两站正式UI改版

- 状态：已完成。
- 日期：2026-10-14（Asia/Shanghai）。
- 需求：REQ-028 / REQ-029，遵守ADR-011/012/013。
- 前置：[TASK-018](TASK-018.md)、[TASK-020](TASK-020.md)样例交付；原03保留、5175画廊保留。
- 用户确认：5173企业简洁工作台/登录+蓝白视差SaaS介绍；5174柔和界面工作台/登录+紫色视差企业介绍。用户指定威馳騰香港官网为5174企业内容参考。

## 范围与验收

- [x] 两站色彩/字体/间距/状态/响应式主题，使用本地系统字体。
- [x] 两站根路径公开介绍、视差分区、独立登录入口，手机/减少动态降级，不读取私有API。
- [x] 总台真实汇总指标、HTTP状态及站点连接，保留权限控制的账号管理入口，不持业务内容与凭据。
- [x] G-BOS地图/回放、运营、报表、管理、整车、权限及n8n共22个路由适配，不使用演示验证码或虚构AI。
- [x] 沿用各自真实密码/图形验证码、会话/接口/权限；五层结构保留。
- [x] 类型/构建、浏览器交互与视觉、两站独立边界检查，明确历史问题及未验证范围。
- [x] 文档同步并归档，无Git暂存/提交/推送。

## 改动文件

- Web/frontend/src/presentation/views/saas/Portal.vue、Dashboard.vue、Login.vue、NetworkIllustration.vue。
- Web/frontend/src/presentation/layout/CorporateShell.vue、layout/index.vue、views/index.vue、views/login.vue。
- Web/frontend/src/app/main.ts、router/index.ts、permission.ts；shared/assets/styles/corporate.css、images/corporate-network.svg。
- Web/G-BOS/frontend/src/presentation/gbos/CompanyIntro.vue、VehicleIllustration.vue、Portal.vue、Login.vue、FleetConsole.vue、FleetMap.vue。
- Web/G-BOS/frontend/src/app/gbos/main.ts；shared/gbos/soft.css、soft-road.svg。
- README.md、Web/G-BOS/README.md；docs/ui-rollout.md、ui-directions.md、architecture.md、web-architecture.md、requirements.md、api.md、development.md、progress.md；tasks/current.md与本归档。

## 验证记录

从各站frontend运行（本机使用已配置Node的绝对路径）：

- G-BOS：node node_modules/vue-tsc/bin/vue-tsc.js --noEmit，通过。
- 两站：node node_modules/vite/bin/vite.js build --mode production，通过。
- G-BOS：node node_modules/vitest/vitest.mjs run --config vitest.config.ts，16通过、1跳过；跳过为未启用在线认证开关，已由真实浏览器登录另验。
- 总台：vue-tsc --noEmit仍为原49项错误；改版前后错误清单逐项对比无新增。未修复无关上游组件，不标为全量类型通过。
- 隔离Chrome真实UI82项：公开页不登录/不调用私有API，桌面/390px手机无页面溢出，视差与减少动态降级，密码不预填/不持久化，密码/验证码登录、退出守卫，真实指标，车辆选择，22个G-BOS路由和零页面异常。
- 额外Chrome18项：总台站点锚点/授权用户页/介绍锚点/焦点，G-BOS业务组/页签，车辆表单桌面手机/窄屏边界/关闭，CSV下载、轨迹播放，企业图片加载/导航锚点/加载失败SVG插画。
- python Web/G-BOS/scripts/verify-sites.py：19项会话/凭据/汇总白名单边界通过，临时数据清理。
- 桌面/手机介绍、登录、地图、运营/报表/权限/n8n及弹窗截图经视觉查看；过程中修复SVG文字过大、导航占高、手机弹窗裁切和站点锚点。
- 日志与截图位于忽略的.local/ui-rollout；原界面备份在.local/ui-rollout/before。

## 限制与剩余问题

总台49项历史类型错误保留；跨浏览器、完整无障碍、生产部署、全部业务写操作未验证。后端构建/测试未运行，后端未改。n8n上传链沿用TASK-017已验证实现，本次只核对展示/状态，不提交分析或邮件。实车、规则、AI及报告转发仍未实现。

企业内容和三张产品图引用用户指定公开站点，来源在[正式UI说明](../../docs/ui-rollout.md)。正式Logo、版权归属、联系方式、发布文案与生产图片托管待提供。公司页面不宣称参考企业已经使用当前G-BOS系统。图片与地图瓦片依赖外部网络，有图片失败插画和底图失败提示。

无新增架构技术决策、API、表或业务数据。确认后归档完成，当前任务待分配。
