# 采集与对照记录

日期：2026-10-28。通过用户自行登录的浏览器只读查看 G-BOS，重建为模板的 Next.js/React 源码；没有复制生产 JS bundle 作为实现。

桌面原站：1440×900，顶部 60px、工作区标签 51px、页面内边距约20px；车辆树宽330px，间距20px；地图工具栏35px、下部表格约200px。系统字体 PingFang SC / Arial / Microsoft YaHei，蓝色主色约 #2d9bf6，页面背景 #f6f7fa。

| 原站资源 | 本地资源 |
| --- | --- |
| https://locomotive.obs.cn-east-3.myhuaweicloud.com/2025%2F02%2F28%2F%E5%9B%BE%E7%89%871_20250228091833A016.png | public/sites/gbos/logo.png |
| https://intl.g-bos.cn/static/img/top-bgImg.afb6c649.png | public/sites/gbos/header.png |
| https://intl.g-bos.cn/static/img/banner1.2629b547.png | public/sites/gbos/login-banner.png |
| https://intl.g-bos.cn/static/img/avatar.56a467cd.png | public/sites/gbos/avatar.png |
| 页面中 SVG symbol（history_manages、operate-manage 等） | public/sites/gbos/*.svg |
| 原站已加载的公开 z=6 基础图块（地址见 map-assets.json） | public/sites/gbos/tile-X-Y.png |

图片内容已通过实际本地渲染检查，PNG 资源均为图片，SVG为提取的矢量资源。china.json 是早期底图备用采集资源（DataV公开省界），最终界面未引用。

## 对照截图

- source-desktop.png：原站首页，1440×900，车辆未选择。
- source-mobile.png：原站390×844，移动导航展开状态。
- local-desktop.png：本地1440×900，车辆未选择。
- local-selected-desktop.png：本地车辆选中状态。
- local-mobile-menu.png：本地390×844，移动导航展开状态。
- local-login-desktop.png：本地登录展示页。
- local-alarm-desktop.png：本地报警空状态，展开筛选并查询后的状态。

对照结论：主要桌面几何、蓝色导航、车辆树/地图/表格结构与公开地图图块已复刻。字体、次要图标、部分间距、菜单层级、移动导航和报警插画存在差异。真实数据与后台行为未复刻；完整限制及验证范围见根目录 README-GBOS.md。
