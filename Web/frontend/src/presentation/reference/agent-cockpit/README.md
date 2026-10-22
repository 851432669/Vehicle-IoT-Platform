# AgentCockpit 原版浏览器效果

来源：https://github.com/levywang/AgentCockpit

固定提交：`65db66cdfdd6ab5d9b4d0e3429ab9d65135fb9ea`，2026-10-22获取，MIT，版权2026 Levy,Wang，许可见LICENSE。upstream-manifest.json记录上游src逐文件SHA256，便于核对改动。

清单哈希取自获取时的Windows工作副本；Git会按core.autocrlf规范化文本换行，核对仓库文本时需先统一CRLF/LF。上游原有的少量末尾空行、尾随空白保留，以便比较固定来源内容。

保留上游MainStage Canvas几何/渲染/动画、CSS、MetricRail及五个底部面板，没有用Vue重画相似图案。两个原文件仅将真实遥测的说明改为模拟：MetricRail.tsx、MainStage.tsx；其他原文件按固定提交保留。

browser/是本项目适配层：React入口、仅视觉设置的控制台、限定命令与状态消息。没有挂载原生锁屏弹窗、桌面模式或文件监听UI。Wails/Go桥接不提供，全部数据来自上游浏览器模拟/fallback，CPU/内存也不是本机实测。未启动上游Go程序。

从Web/frontend执行npm ci、npm run dev（或npm run build:prod）。React19.2.8/react-dom19.2.8、esbuild0.27.7、JetBrains Mono字体5.2.8由主工程package-lock固定为构建依赖。Vue仍为主框架。predev/prebuild:prod/prebuild:dev会构建单文件预览到public/agent-cockpit（忽略的生成物）；手动重建使用npm run build:cockpit-reference，不直接改生成HTML。

不访问Google字体服务：JetBrains Mono以data字体内嵌，中文使用系统字体。字体SIL OFL1.1许可见FONT-LICENSE；构建一并输出上游、字体、React和ReactDOM许可。

/traffic由Vue登录与ops:site:view检查保护。内层只包含可公开的模拟静态预览，使用仅allow-scripts的opaque-origin iframe，内存Storage与CSP阻止网络连接/表单提交/读取父页面凭据。HTML可直接访问，但不承载真实指标或身份。父子之间只传pause/theme/speed/console视觉命令与对应状态，检查消息源，不传Token、业务数据或任意脚本。

上游UI中的模拟AI名称/代码片段不表示已接入真实AI、用户文件或车辆。减少动态默认暂停，隐藏页面暂停主舞台。系统遥测面板保留上游fallback模拟行为，不作为监控指标使用。

TASK-028补充：index.html为流量版（browser/traffic-main.tsx、GlobeStage.tsx、traffic.css）；原版移至original.html。流量版通过限定构建替换复用原MainStage算法，改为流量文案、青蓝配色、按请求量控制粒子数量；原始src不修改，来源清单继续有效。application/services/observatory.ts提供状态与聚合，infrastructure/api/ops/observatory-demo.ts提供合成数据，shared/assets/maps提供Natural Earth陆地坐标与显示点。登录主页面/index与/traffic/globe使用同一沙箱与会话，/metrics保留真实累计指标。详细契约见docs/traffic-operations.md。
