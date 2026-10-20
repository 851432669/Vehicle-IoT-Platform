# TASK-023：威驰腾车型图片与官网交互首轮完善

- 状态：已完成（首轮范围）。
- 日期：2026-10-15（Asia/Shanghai）。
- 需求：REQ-030，延续REQ-029；用户授权联网搜索威驰腾车辆图片，逐步完善此前录屏中讨论的官网功能。
- 范围：仅5174公开官网；5173、后端API、业务数据模型和身份架构不变。

## 验收结果

- [x] 检查main分支、现有未跟踪修改、根/两级规则和进度/任务，备份将修改的入口。
- [x] 联网检索威驰腾官方资料，六类原图逐张核对；12张本地WebP共596626字节，保留来源、日期和SHA-256。
- [x] 顶部乘用车/商用车/客车图文产品菜单：桌面悬停、键盘、手机点击、Escape/点击外部关闭。
- [x] 车型精选近满屏轮播，自动/手动/暂停，悬停/聚焦/减少动态/隐藏标签暂停并清理计时器。
- [x] 六个公开产品系列目录/独立详情、分类与搜索组合、即时搜索/空结果/重置、可分享URL；未知产品给出明确空页。
- [x] 图文进入视野时显现，减少动态直接可读；手机/平板/窄屏适配，图片失败不伪造车型实拍。
- [x] 使用真实官网图片/分类，不编造乘用车型、型号、参数、发布日期；首页称“车型精选”而非虚构新品。
- [x] 类型/构建、20项前端测试、70项浏览器检查及19项两站隔离检查通过；文档同步归档。

## 改动文件

- Web/G-BOS/frontend/src/shared/gbos/vehicle-types.ts、website.css、vehicles/下12张WebP与README.md、sources.json。
- infrastructure/gbos/vehicle-catalog.ts：官网来源的本地公开目录适配器。
- application/gbos/product-catalog.ts：分类、NFKC/长度规范化、多词/别名匹配、目录查询/相关产品。
- presentation/gbos/website/WebsiteHeader.vue、ProductSearch.vue、VehicleSpotlight.vue、VehicleCard.vue、ProductImage.vue、RevealBlock.vue、WebsiteFooter.vue。
- presentation/gbos/CompanyIntro.vue、VehicleDirectory.vue、VehicleDetail.vue；app/gbos/router.ts、main.ts。内部FleetConsole改为按需加载，认证守卫保留。
- frontend/tests/product-catalog.test.ts：中文/英文/别名、多词、分类组合、乘用车空目录、异常URL、未知详情与相关车型边界。
- Web/G-BOS/api/contracts/public-website.md、api/README.md、Web/G-BOS/README.md。
- 根README.md、THIRD_PARTY_NOTICES.md；docs/requirements.md、api.md、architecture.md、web-architecture.md、development.md、ui-rollout.md、progress.md；tasks/current.md及本归档。

## 验证

| 检查 | 结果与范围 |
| --- | --- |
| node node_modules/vue-tsc/bin/vue-tsc.js --noEmit | G-BOS通过 |
| node node_modules/vite/bin/vite.js build --mode production | 通过；公共入口约304.46KB、gzip114.20KB，FleetConsole按需约195.85KB；无此前500KB主块警告 |
| node node_modules/vitest/vitest.mjs run --config vitest.config.ts | 20通过、1跳过；跳过为未开启环境开关的在线认证用例，真实浏览器认证另验 |
| Chrome主检查63项 | 首页/本地图片、自动/手动/暂停轮播、悬停/键盘/关闭菜单、Logo回首页、搜索/空结果/筛选/分享/转义、六系列详情与刷新/未知id、滚动入场、390px手机、焦点返回、减少动态/图片失败、匿名公开页无业务API请求、零页面异常、私有守卫/真实验证码 |
| Chrome补充7项 | 768/360宽度目录与菜单、真实密码/验证码登录进入按需工作台、六辆原模拟车加载、真实退出 |
| python Web/G-BOS/scripts/verify-sites.py | 19项会话/凭据/仅汇总白名单检查通过；临时数据清理 |
| 文档/来源检查 | 相对链接、需求/决策编号、既有PowerShell语法；原始/优化图片SHA-256可追溯 |

截图经视觉查看并修复菜单图片挤压文案、标题不均衡换行、鼠标悬停菜单Escape关闭；搜索原生dialog关闭事件按异步完成验证。日志、脚本和截图在忽略的.local/catalog-rollout，原代码备份在before，原始JPEG在source；没有保存登录密码或Token。

## 使用与限制

[官网首页](http://127.0.0.1:5174/)、[目录](http://127.0.0.1:5174/vehicles)、[示例详情](http://127.0.0.1:5174/vehicles/electric-bus)。素材见[图片记录](../../Web/G-BOS/frontend/src/shared/gbos/vehicles/README.md)，公开路由/数据与权限见[官网契约](../../Web/G-BOS/api/contracts/public-website.md)。

当前是六个产品系列，不是完整实车型号库。乘用车暂预留；具体车型参数、技术下载、多语言、联系提交、正式企业素材和后台内容管理仍待后续完善。没有虚构图片与车型一一对应的型号或新品日期。图片版权归原权利人，页面提供来源，不宣称经营/销售授权。

完整Safari/Firefox/真机触屏、完整无障碍、生产部署、全部业务写操作与后端构建/测试未验证；后端未改。总台49项既有类型问题未涉及，本次不宣称修复。没有触发n8n分析/邮件，没有Git暂存/提交/推送。当前任务待分配，后续TASK-024。
