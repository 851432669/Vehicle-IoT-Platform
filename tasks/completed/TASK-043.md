# TASK-043：按截图绘制成套箭头与手形（2026-11-06）

状态：已完成并更新5175，未提交推送或改版本。

依据用户提供的Computer Use指针截图，将默认箭头重新绘制为紧凑斜向四顶点造型，黑色实心、细浅色描边与柔和阴影；另按用户追加要求绘制同风格手形，不套用系统手形。箭头与手形源文件在workspace/public/brand/pointer-arrow.svg、pointer-hand.svg，原生cursor采用内嵌SVG以兼容受限iframe。两图画布均28×30，实际图形尺寸约19–24像素，并非40像素大光圈。

默认只设html/body；仅可点击语义入口采用自绘手形，使用低优先级:where选择器及定向!important覆盖登录按钮等已有pointer声明，避免再次全局覆盖body *。输入框仍text，地图保留grab/grabbing，禁用/忙碌保持原生状态。

官网、工作台、大屏和精简动画HTML同步。新增/brand/pointer-preview.html，对比浅/深背景，展示2倍及实际大小并提供鼠标悬停试用；未修改用户原参考截图或13秒动画文件，视频内容未改变。

完整构建通过（0错误/13警告）。verification/cursor043.cjs使用真实验证码登录，验证新箭头造型/阴影无光圈、自绘手形确实应用于登录和工作台按钮、大屏iframe默认及按钮指针、输入text、地图grab/grabbing、禁用not-allowed/忙碌progress，pageErrors为空。已查看cursor043-preview.png的实际渲染，结果见cursor043-results.json。本轮为按截图重绘，不声称提取了Computer Use原始素材；没有重测业务数据或写接口。
