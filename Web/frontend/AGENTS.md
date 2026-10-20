# Web 前端开发规则

本规则补充根目录 AGENTS.md。工程沿用 Vue 3 + TypeScript + Vite + Pinia 和匹配的 RuoYi 前端，源码必须落入以下实际层次。

## 源码层次
- src/app：main、App、路由、路由守卫与插件装配，只承担启动和全局集成。
- src/presentation：views、components、layout、directive 和 UI 工具，承担显示、用户交互与页面布局。
- src/application：Pinia store、hooks、业务权限/字典/标题服务，承担状态管理与前端用例编排。
- src/infrastructure：API 客户端/传输 DTO、统一 HTTP 请求、安全/令牌工具、实时连接与缓存适配。
- src/shared：共享配置、全局类型、枚举、语言、静态资源与通用工具，不存放新的页面业务。

## 依赖与接口
1. 视图使用 application 的状态/用例或 infrastructure/api 的类型化接口，不在新页面创建第二套 Axios 客户端或复制 token/加密逻辑。
2. API DTO 留在对应 infrastructure/api 模块，页面状态留在 application；没有确认车辆模型时不编造领域实体。
3. 路由装配在 app，动态页面仅扫描 presentation/views；保持服务端返回的组件标识规则。
4. 通用新代码不能从 shared 反向依赖页面或 store；UI 组件不直接修改全局路由和底层缓存。
5. 继承的 request 拦截器仍依赖 store/router 等 RuoYi 集成机制。本次为物理分层与路径迁移，没有宣称完成所有历史循环依赖解耦；后续按独立任务处理。
6. 模块导入使用更新后的 @/app、@/presentation、@/application、@/infrastructure、@/shared 或同层相对路径，不恢复旧平铺路径。

## 配置与验证
npm 锁文件必须保留。本地 .env 不入库，示例配置不包含真实密钥。自动导入类型生成至 shared/types，SVG 图标位于 shared/assets/icons/svg。

从 Web/frontend 执行必要构建/测试。将结果和未验证事项同步根目录文档；构建通过不代表登录与租户权限通过。
