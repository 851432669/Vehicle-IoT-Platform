# TASK-027：AgentCockpit原版浏览器效果

- 状态：已完成。
- 日期：2026-10-22（Asia/Shanghai）。
- 需求：REQ-031，用户要求两种效果先做第一种，并明确先复现AgentCockpit原版。
- 分支：dev，基线b99ed97。未提交或推送。
- 契约：[效果说明](../../docs/traffic-observatory.md)。

## 验收

- [x] 检查Git/层级规则和现有汇总指标，保留两站独立后端/数据/身份边界。
- [x] 引入固定MIT源码，直接使用MainStage Canvas、原CSS、字体及五面板；上游SHA/逐文件清单、许可与适配说明保留。
- [x] 原版效果作为5173/traffic默认入口，工作台截图卡与导航可进入；原概念稿保留/traffic/concept。
- [x] 原版飞轮/密集光纤/彗星/冲击波、粒子面板、暂停、深浅色、速度/视觉设置、全屏及响应布局可用；所有数据标为模拟。
- [x] 浏览器沙箱不访问父页面凭据或业务API；原生桌面/文件监听UI不挂载，不启动Go/Wails或真实AI监听。Vue主工程不替换。
- [x] 登录守卫与ops:site:view展示检查保留；加载/全屏失败有提示，减少动态默认暂停，离页销毁上下文。
- [x] 完成构建/相关测试/文档更新，第二种地球星环版记录为TASK-028待开始。

## 文件

Web/frontend：路由、CorporateShell/Dashboard入口、OriginalTraffic.vue、原版reference源码/清单/许可/browser适配、预览构建脚本、package与锁文件、tsconfig排除隔离预览、gitignore生成物、原版截图卡；概念稿Traffic.vue/FlowStage.vue、infrastructure模拟适配与application状态、8项测试和Vitest配置。

文档：README、THIRD_PARTY_NOTICES、architecture、requirements、api、traffic-observatory、progress、current及本归档。

## 验证与限制

- npm run build:prod通过，包含单文件原版预览生成和Vue生产构建；字体与React无需运行时外网，生成HTML及各许可证进入dist。
- vitest run：8项通过，覆盖状态/筛选/异常/暂停/历史上限与生命周期；概念稿最初45项浏览器交互通过。
- 原版最终浏览器29项通过：Canvas动态/暂停/恢复、五面板、主题、设置/速度/扫描线、全屏、桌面/手机、沙箱凭据隔离、无业务/外部调用、减少动态、匿名及无权限展示；runtime errors=0。截图人工查看，未声称与上游逐像素比较。
- vue-tsc --noEmit不通过：仍为49项历史错误，与本轮检查基线逐项一致，新增文件无报错。独立React源码由esbuild打包验证，不宣称上游全部TS严格类型检查通过。
- 浏览器认证/权限使用fixture，未验证本轮真实账号登录/后端授权/全租户隔离；未改后端。没有实车指标、真实AI工具/文件监听或系统遥测，CPU/网络面板亦模拟。
- 文档链接/编号、git diff --check通过。原有8080/5173开发服务与MySQL/Redis已启动，5174业务源码/服务未在本任务中调整。

后续：TASK-028地球星环效果，REQ-031整体保留“已确认”，不把两种都标为已实现。
