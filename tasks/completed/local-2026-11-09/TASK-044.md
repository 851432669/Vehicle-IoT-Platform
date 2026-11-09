# TASK-044：圆润指针与微光描边（2026-11-06）

状态：已完成并更新5175，未提交推送或改版本。

按用户反馈，将箭头原直线多边形替换为二次贝塞尔圆角轮廓，实际圆润化尖端、外角及内折角；手形掌根同步使用曲线收角。保留28×30画布和原点击热点，黑色实心不变，浅描边采用渐变，并以局部描边模糊形成轻微蓝白边光，保留轻阴影。未增加跟随DOM、动画或点击拦截。

两份SVG与内嵌cursor CSS保持同步，官网、工作台、受限大屏iframe及精简动画HTML同步。更新/brand/pointer-preview.html的浅深背景对照。文本、地图抓取/拖拽、禁用和忙碌状态不变。

完整npm run build通过。复用cursor043.cjs（增加QA_PREFIX避免覆盖旧结果），以cursor044命名保存检查与图片：官网、登录、短片预览、工作台自绘手形及大屏iframe、text/grab/grabbing/not-allowed/progress均通过，pageErrors为空。已实际查看cursor044-preview.png的浅深背景渲染。未重新核验业务数据或写接口。
