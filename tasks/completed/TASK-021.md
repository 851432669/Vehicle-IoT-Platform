# TASK-021：G-BOS简体中文与场景背景

- 状态：已完成。
- 日期：2026-10-15（Asia/Shanghai）。
- 需求：REQ-029界面细化；用户要求G-BOS字体使用简体，并更换背景图片。
- 范围：5174前端文案、字体和公开介绍背景；不改变5173、API、数据模型、登录或租户权限。

## 验收

- [x] 检查main分支、已有未跟踪文件、根和两级AGENTS、README/进度/任务，保留现有工作。
- [x] 企业品牌、正文、图片替代文字、页脚统一简体“威驰腾”，售后支援改为售后支持。
- [x] 主题优先简体中文系统字体；原zh-CN保留，输入框/按钮继承，不下载字体。
- [x] 新增远山公路、城市充电、智慧路网三套原创本地SVG，替换四段介绍的重复背景，保留旧资源。
- [x] 保留浅紫柔和风、桌面视差、手机/减少动态降级，文字可读且无页面横向溢出。
- [x] 类型检查、生产构建、相关浏览器检查，更新进度和任务并归档。

## 改动文件

- Web/G-BOS/frontend/src/presentation/gbos/CompanyIntro.vue：品牌和文案简体化。
- Web/G-BOS/frontend/src/shared/gbos/soft.css：字体栈、分区背景。
- 同目录新增scenery-road.svg、scenery-city.svg、scenery-network.svg。
- README.md、docs/requirements.md、docs/ui-rollout.md、docs/progress.md、tasks/current.md及本归档。

## 验证

- G-BOS frontend：node node_modules/vue-tsc/bin/vue-tsc.js --noEmit，通过。
- G-BOS frontend：node node_modules/vite/bin/vite.js build --mode production，通过。
- 隔离Chrome28项检查通过：zh-CN、简体品牌/替代文字、字体优先级、四段新背景/本地SVG、三套独立场景、桌面/390px手机无横向溢出、手机/减少动态降级、登录输入框字体、真实验证码仍显示、零页面运行异常。
- 桌面介绍及手机截图经视觉检查；日志/截图在忽略的.local/ui-simplified，原目标文件备份在该目录before。
- 未运行后端测试、完整业务/权限/认证回归和跨浏览器检查；本次仅文案/CSS/SVG修改，不将公开页和登录展示检查冒充完整业务验证。

## 结果与剩余项

本任务已完成，不新增架构决策或接口。参考官网链接/原产品照片仍保留，历史文档里的官网繁体名称作为来源记录保留；当前页面展示为简体。正式企业Logo、联系方式与发布资料仍待提供。不暂存、不提交、不推送Git。当前任务待分配，后续使用TASK-022。
