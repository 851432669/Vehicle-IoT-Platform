# TASK-042：指针尺寸与交互形态修正（2026-11-06）

状态：已完成并更新5175，未提交、推送或更新版本。

用户指出此前原创近似指针明显偏大且交互不会变形。确认原样式body *与!important把按钮、地图等自身cursor全部覆盖；并非Computer Use的原始素材，不能称为一比一同款。

将默认箭头画布从40×40调整为24×26，去除光圈和滤镜，保留黑色填充/细白描边。仅设置html/body默认cursor，删除body *强制覆盖；按钮、链接与常见点击入口恢复pointer手形，文本输入为text，地图沿用Leaflet原生grab/grabbing，禁用/忙碌分别not-allowed/progress。没有增加JS跟随层或计时器。官网、工作台、大屏继续共用同一份样式；重新生成短片HTML以同步内嵌指针，2.8秒视频内容未改变。

完整构建通过；verification/cursor042.cjs实际验证码登录，检查落地页、登录、短片预览、小号SVG尺寸和无光圈，工作台品牌/搜索按钮手形、密码输入text、地图grab/grabbing、大屏受限iframe默认箭头/按钮手形、禁用与忙碌状态均通过，pageErrors为空。地图拖动状态验证采用真实Leaflet的body.leaflet-dragging类，没有修改产品地图逻辑。结果cursor042-results.json。当前为尺寸和语义交互修正，不声称拿到了Computer Use原始指针文件。
