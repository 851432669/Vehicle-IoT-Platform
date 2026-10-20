# Web 后端开发规则

本规则补充根目录 AGENTS.md。工程为已确认的 RuoYi-Vue-Plus 5.6.2，沿用 Maven 模块及 Spring Boot REST MVC，不为目录美观重写上游租户与权限机制。

## MVC 与职责分层
- controller：HTTP 入口、参数校验、认证/权限声明、调用 Service、返回统一响应。不在新业务 Controller 中直接操作 Mapper、拼 SQL 或解析大文件。
- service / service/impl：业务规则、事务、租户/数据权限与跨资源编排；接收 BO，返回 VO 或业务结果。
- mapper + resources/mapper：数据库映射、SQL 与查询实现，使用现有 MyBatis-Plus/租户和数据权限机制。
- domain：数据库实体；domain/bo 为请求/业务输入，domain/vo 为响应视图数据。响应不能直接泄露实体中的内部或敏感字段。
- MVC 的 View 通过 JSON/VO 表达，由 Vue 展示；不创建假的服务端 views 目录或重复一套前端模板。

## 模块位置
- gbos-admin：应用启动入口及已有认证/入口控制器。
- gbos-modules/gbos-system：已有租户、用户、组织、角色等模块，内部已有上述分层。
- gbos-common：租户、鉴权、数据权限、缓存等公共能力。
- 新车辆/导入业务先定义需求、BO/VO、API 和异常，再决定模块；不预先生成未知业务数据表。

规则适用于新增和修改的业务。继承的上游示例或跨层实现按具体任务评估，不顺带批量改写。

## 验证与文档
从 Web/G-BOS/backend 执行相关 Maven 检查。结果同步根目录 docs/progress.md、tasks/current.md；接口和架构变化更新 docs/api.md、docs/web-architecture.md 与必要 ADR。应用启动、租户隔离未实测时标记未验证。
