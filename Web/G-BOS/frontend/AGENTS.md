# Web 前端开发规则

本规则补充根目录与Web/G-BOS规则。ADR-012要求5174全新产品界面：Vue3/TypeScript/Vite/Pinia保留，重建自身布局、路由和业务状态；只复用认证协议，不加载RuoYi布局/管理菜单/演示页。旧前端副本保留作迁移参考，不能作为新入口或宣称参考平台设计已经实现。活动源码使用各层的gbos目录；五层职责继续适用。

## 源码层次
- src/app：main、App、路由、路由守卫与插件装配，只承担启动和全局集成。
- src/presentation：views、components、layout、directive 和 UI 工具，承担显示、用户交互与页面布局。
- src/application：Pinia store、hooks、业务权限/字典/标题服务，承担状态管理与前端用例编排。
- src/infrastructure：API 客户端/传输 DTO、统一 HTTP 请求、安全/令牌工具、实时连接与缓存适配。
- src/shared：共享配置、全局类型、枚举、语言、静态资源与通用工具，不存放新的页面业务。

## 依赖与接口
1. 视图使用G-BOS自身application/gbos与infrastructure/gbos客户端，复用纯加密工具并按既有协议认证；不得依赖旧request拦截器所绑定的RuoYi路由/store/UI。
2. API DTO 留在对应 infrastructure/api 模块，页面状态留在 application；真实车辆模型未确认时不冒充实车实体；ADR-013授权的模拟类型与真实接入契约分开。
3. 新入口为app/gbos，使用自身产品路由与权限；不把RuoYi服务端管理菜单作为本站导航。
4. 通用新代码不能从 shared 反向依赖页面或 store；UI 组件不直接修改全局路由和底层缓存。
5. 活动前端不加载旧request/store/router或UI插件。自己的认证客户端依赖纯加密工具与共享DTO，页面依赖独立应用状态；Node端开发流量采集不得进入浏览器模块图。
6. 模块导入使用更新后的 @/app、@/presentation、@/application、@/infrastructure、@/shared 或同层相对路径，不恢复旧平铺路径。

## 配置与验证
npm 锁文件必须保留。本地 .env 不入库，示例配置不包含真实密钥。自动导入类型生成至 shared/types，SVG 图标位于 shared/assets/icons/svg。

从 Web/G-BOS/frontend 执行必要构建/测试。将结果和未验证事项同步根目录文档；构建通过不代表登录与租户权限通过。
