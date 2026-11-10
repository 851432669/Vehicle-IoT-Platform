# 2026-11-03 视觉与动效增量

3011使用与3013一致的顶部业务导航及模块快捷栏；小屏仍保留横向顶部导航，原功能可通过滚动菜单和全功能搜索访问。车辆树作为监控页面内部功能保留。
Overview参考Forecast Center公开介绍中的极光色层、玻璃面板、入场、悬停及轮播设计方向，自行实现车辆运营内容；没有获取或复制付费完整提示词。
实际集成gsap，采用matchMedia/context作用域清理、图表切换入场、动态列表交错进入、离屏/后台暂停的极光层。车辆状态切换使用原有目录，无新增业务请求。
实际复制本地React Bits SpotlightCard及CSS到atlas/src/components/sites/gbos/motion，并保留原始许可证；将渲染期ref赋值移到effect以适配当前React规范。卡片作为本站UI使用，不单独提供组件产品。
Uiverse只参考扫光、分段选中、高光边缘交互模式，自行编写CSS；没有声称安装“Uiverse组件库”。

5175继续沿用Vue3。新wisdomEnhancements.ts和wisdom-enhancements.css提供GSAP滚动进度、服务卡入场、轻微倾斜/聚光与按钮反馈，由原motionDetails生命周期装配并清理。没有加入React运行时，也未改认证、车辆目录或接口。

验证：3011 lint 0错误/10条既有警告，类型与生产构建通过。5175类型、专用构建通过，20项测试通过/1项真实认证测试既有跳过。
浏览器：3011顶部菜单、3个React Bits卡片、GSAP实际变换、车辆前后切换、趋势与动态筛选、原58页可访问、390px无横向溢出、减少动态稳定；5175九款车型保留，展廊按钮、服务聚光、小屏无溢出、减少动态清理进度层均通过。两站pageerror为空。
证据：verification/motion-upgrade.json及atlas-forecast、wisdom-motion等截图。未做低端真机帧率和完整真实登录回归，未提交推送。

参考：https://motionsites.org/zh/prompts/forecast-center 、https://gsap.com/resources/React/ 、https://uiverse.io/ 、本地E:/Projects/react-bits。
