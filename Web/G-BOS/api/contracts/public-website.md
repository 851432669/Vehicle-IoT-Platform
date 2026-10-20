# 公开车型官网：路由与目录契约

最后更新：2026-10-15。REQ-030 / TASK-023。

## 范围与权限

本轮仅5174公开官网。**以下是前端页面路由，不是新增后端REST API。** 无需登录，不查询业务车辆、遥测、企业用户或内部报表，不带业务Token；5173总台不读取产品目录或业务凭据。既有/login及/workspace/*认证、会话和后端权限不变。

| 前端路径 | 行为 |
| --- | --- |
| / | 车型精选轮播、图文导航、企业/产品/车联网介绍 |
| /vehicles | 公开产品系列目录，缺少筛选时显示全部已收录内容 |
| /vehicles?category=bus、commercial、passenger | 客车/商用车/乘用车分类；passenger目前为空并明确提示 |
| /vehicles?q=关键词 | 本地公开目录检索，可与category组合；URL可分享/刷新 |
| /vehicles/:id | 对应系列详情、来源、产品方向与关联系列 |

未知产品id显示“暂未收录”和返回目录入口，不冒用另一车型。未知/数组形式category回退all；异常q回退空，NFKC规范化、裁剪至64字符；多个词同时匹配，英文忽略大小写，支持目录维护的中文/英文别名。查询作为文本渲染，不插入HTML。SPA未知详情页不声称返回服务端HTTP 404。

## 公开数据

PublicVehicle类型在shared/gbos/vehicle-types.ts，数据适配器在infrastructure/gbos/vehicle-catalog.ts，本地查询用例在application/gbos/product-catalog.ts。字段为id、name、english、category、energy、headline、summary、story、tags、aliases、image、thumbnail、sourceImage、sourcePage。无tenantId、客户信息、业务车辆ID、真实位置或凭据。分类是官网展示分组，不是正式业务车辆数据模型。

当前六个系列：electric-bus、hydrogen-minibus、hydrogen-truck、hydrogen-bus、electric-van、special-vehicle。文字为简体中文整理，图片和动力分类按官网记录；不编造乘用车型、型号、发布日或技术参数。“车型精选”表示首页推荐，不宣称新品发布。特殊用途车辆动力保持“以具体车型为准”。

## 前端交互与错误

- 顶部产品菜单桌面悬停/点击、键盘按钮和Escape可操作，手机使用展开导航与点击；点击空白或路由变化关闭。
- 轮播支持型号/前后切换、自动每6.5秒、暂停/恢复；鼠标悬停、焦点停留、标签不可见或减少动态时暂停，卸载清理计时器。
- 原生dialog提供搜索弹窗、即时结果、热门词、空结果和清空；关闭恢复触发按钮焦点，不保存搜索历史或请求业务接口。
- 图文使用IntersectionObserver一次入场；不支持观察器或减少动态时内容直接可读。图片失败显示对应系列名称和“图片暂不可用”，不把巴士插画冒作其他车型实拍。
- 本轮不做技术资料下载、多语言、联系提交、实车型号参数、后台内容管理或付费商城；后续明确来源/接口/权限后再扩展。

素材与来源见[图片记录](../../frontend/src/shared/gbos/vehicles/README.md)，运行入口见[G-BOS说明](../../README.md)。
