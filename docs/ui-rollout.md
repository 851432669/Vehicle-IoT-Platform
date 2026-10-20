# 两站正式界面与公开入口

最后更新：2026-10-15。REQ-028 / REQ-029 / TASK-019、TASK-021。

TASK-023 / REQ-030首轮官网交互已实现：[首页](http://127.0.0.1:5174/)增加自动/手动/可暂停车型精选轮播及图文产品菜单；[车型目录](http://127.0.0.1:5174/vehicles)支持分类和即时搜索，六个公开产品系列各有本地详情页。简体/柔和色系保留，文字和图片进入可视区时显现；手机、键盘、减少动态、空结果及图片失败均有处理。官网搜索仅本地公开目录，不能查询内部车队。

图片按用户授权从威驰腾官网收集，六张展示图和六张缩略图共596626字节，来源与校验见[素材记录](../Web/G-BOS/frontend/src/shared/gbos/vehicles/README.md)。乘用车目前预留，不编造车型；首页使用“车型精选”而非未经核实的新品发布。具体型号/参数、技术下载/多语言/联系提交与内容后台仍待完善。路由/字段/边界见[公开官网契约](../Web/G-BOS/api/contracts/public-website.md)。

本轮新增WebsiteHeader、ProductSearch、VehicleSpotlight、VehicleCard、ProductImage、RevealBlock、WebsiteFooter位于presentation/gbos/website；VehicleDirectory/VehicleDetail在presentation/gbos，公开目录适配器在infrastructure/gbos/vehicle-catalog.ts，查询用例在application/gbos/product-catalog.ts，类型与素材在shared/gbos，主题为website.css。私有工作台改为按需加载，保留原认证守卫。类型/构建、20项前端测试通过（在线认证环境测试1项跳过），63项公开/边界浏览器检查及7项平板/窄屏/真实认证检查通过；后台业务写操作、完整跨浏览器和生产发布未验证。

TASK-021：5174界面品牌统一显示简体“威驰腾”，售后用语调整为“支持”，包括图片替代文字。页面语言保持zh-CN，主题优先Microsoft YaHei UI / Microsoft YaHei、PingFang SC、Noto Sans CJK SC / Noto Sans SC，随后回退系统无衬线字体，不下载字体。三套本地原创背景scenery-road.svg（晨光远山公路）、scenery-city.svg（城市与充电场景）、scenery-network.svg（智慧路网）替换介绍页原重复背景；原soft-road.svg保留。浅紫配色、视差与手机/减少动态降级不变。类型/生产构建及28项浏览器检查通过；后端、认证/业务完整回归未运行，本次未改这些逻辑。

用户确认5173采用企业简洁风，5174采用柔和界面风；两个介绍页使用视差分区，与各自工作台配色一致。原5175候选画廊继续保留，03极光玻璃舱未替换。

## 使用入口

| 网站 | 公开介绍 | 登录 | 登录后工作台 |
| --- | --- | --- | --- |
| 指标总台 | http://127.0.0.1:5173/ | http://127.0.0.1:5173/login | http://127.0.0.1:5173/index |
| G-BOS | http://127.0.0.1:5174/ | http://127.0.0.1:5174/login | http://127.0.0.1:5174/workspace/monitor |

公开介绍页不调用私有指标或业务API。登录使用各站既有密码、真实图形验证码与独立会话；密码不预填，不保存在浏览器记住账号配置。总台读取当前采样期间累计指标，没有将累计值伪装成24小时趋势；管理链接继续接受既有权限约束。

## 视觉与交互

总台采用蓝白、清晰边线和较小圆角：主蓝#1d4ed8、文字#172b46、辅助文字#586b83。横向导航、指标卡、站点关系和HTTP状态分布接真实接口；SaaS介绍为平台理念、协作方式和工作空间三段。

G-BOS采用低饱和紫色和圆润实体面板：主色#686195、文字#303248、辅助文字#646579、背景#f8f9fc。八组导航和组内页签覆盖七组21项业务加n8n工作流；监控地图保持主视野，移动端保留车辆列表与详情。车辆编辑弹窗适配窄屏，关闭按钮有可读标签。地图尺寸变化时重新计算可视区域。

使用本地系统字体。介绍页桌面采用固定背景与粘性内容，手机和prefers-reduced-motion关闭固定视差/动画，保留正常滚动。表格在自身容器内横向滚动，键盘焦点可见。完整无障碍审计、Safari/Firefox和生产部署性能未验证。

## 威馳騰内容来源

用户指定[威馳騰香港网站](https://www.wisdommotor.com.hk/zh-HK/)作为5174企业介绍参考。2026-10-14公开读取首页，整理企业介绍、设计/研发/认证/售后能力和纯电动巴士、氢动力小巴、氢动力卡车产品分类；文案为简短整理，没有复制整个网站。

介绍页使用威馳騰 / Wisdom Motor名称，三张公开产品图引用原站assets域名，标注来源并使用no-referrer。加载失败时展示本项目原创商用车SVG插画，明确为示意，不冒充企业实车照片。未导入原站脚本、分析追踪或用户数据，没有填写未经核实的联系方式、成立年份、认证编号及性能数字。页面不宣称威馳騰使用或运营当前G-BOS软件。

车联网能力区保留模拟说明，AI分析与报告转发仍为规划。正式企业Logo、版权归属、联系方式及发布文案待提供；生产发布前应确认正式素材及图片托管安排。

## 实现位置

- 总台：Web/frontend/src/presentation/views/saas（介绍、登录、指标页与关系插图）、presentation/layout/CorporateShell.vue、shared/assets/styles/corporate.css、shared/assets/images/corporate-network.svg；app/router/index.ts和app/permission.ts维护公开入口与守卫，原index/login/layout为薄适配组件。
- G-BOS：Web/G-BOS/frontend/src/presentation/gbos/CompanyIntro.vue、VehicleIllustration.vue、Login.vue、FleetConsole.vue、FleetMap.vue；shared/gbos/soft.css和soft-road.svg；Portal.vue为公开入口适配。各站main.ts装配各自主题。
- 本次没有新增后端API、数据库表或更改租户隔离技术；继续遵守ADR-011/012/013。

## 验证范围

两站生产构建通过；G-BOS类型检查通过，Vitest为16通过、1跳过（该次未开启环境开关控制的在线认证测试）。真实浏览器82项检查覆盖密码/验证码登录和退出、公开与私有路由、移动端、减少动态、G-BOS22个路由与零页面异常；额外18项交互覆盖授权用户页/锚点/键盘焦点、业务组与页签、车辆表单打开关闭、CSV下载、轨迹播放、产品图片加载及失败插画。没有保存业务表单或提交n8n分析/邮件。

Web/G-BOS/scripts/verify-sites.py的19项独立会话与汇总白名单检查通过，临时数据清理。总台全量vue-tsc仍有改版前相同49个历史错误，逐项对比未新增；生产构建成功不等于全量类型通过。未修复无关上游组件错误，后端构建/测试未运行（后端未改）。本机日志与截图位于忽略的.local/ui-rollout，不保存密码或Token。
