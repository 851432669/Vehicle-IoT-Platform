# G-BOS 后端审查（2026-11-09，TASK-051）

## 运行基线和验证范围

5175 是同源业务代理和模拟查询服务，Java 服务运行于 8084。5175 配套的 web/.local/backend.jar 与 E:/Projects/IDEA_Projects/P1/gbos2-review/Web/G-BOS 2.0/backend/gbos-admin/target/gbos-admin.jar 的 SHA-256 相同。Vehicle-IoT-Platform/Web/G-BOS 2.0/backend 是较早的源码副本，只检查该目录会漏掉大量已实现功能。本文核查匹配产物的 Java 源码及实际 5175 代理。

- JDK 21、Maven 离线执行 gbos-admin 及依赖模块 test，显式启用 dev 测试组。业务模块 56 项，失败、错误和跳过均为 0。包括租户隔离、终端并发绑定、报警并发处置、指令领取、业务流程、CAN 信号、MVC 边界和 MockMvc 契约。H2 数据库测试不能代替生产 MySQL 的执行计划或长稳负载测试。
- 8084 的 OpenAPI 包含 74 个 /gbos2 HTTP 方法与路径组合。用管理员真实测试会话对 5175 及 8084 各执行 55 项不同的只读查询，覆盖监控、轨迹、16 类信号、报表、大屏、报警、媒体清单、资产、维保、协议、规则、围栏、指令日志等。逐项状态见同目录 backend051-http.json。Java 和代理都成功返回，模拟报表的数值与原生数据不要求相等。正确拒绝不支持的资产筛选条件，再以页面合法参数复核。另检查了账号列表、监控习惯、匿名监控拒绝、验证码和登录。未在当前运行库执行全量写按钮，实际设备、生产吞吐及所有普通账号权限组合未经本轮验收。
- 已修复并更新 5175：启用短信或邮箱登录时，其获取验证码步骤现在能在登录前抵达 Java 的限流接口。当前环境两种提供方均关闭，返回明确 503；独立本机替身测试验证开启后不会先索取会话，未发送短信或邮件。模拟读复用本次授权的身份，测试检测到一次原生 getInfo；头像写入沿用租户和用户校验。JSON 请求体仅解析一次；报警分页遇到空页即结束。避免全局身份缓存，保留即时降权能力。

## 功能缺口及其影响

| 范围 | 核查结果及待完成事项 |
|---|---|
| 组织与车辆授权 | Java RequestIdentity 携带单个 deptId，车辆/遥测查询以 tenant_id 和 dept_id 等值限制。IAM 的当前部门及下级、管理员本企业等角色语义没有完整传递到这些查询；跨部门、组织子树和单车授权仍需统一授权模型、跨租户拒绝用例。 |
| 媒体、指令和 CAN | 文件查询、上传、播放及标准化 CAN 解码已有实现。实车直播、设备协议网关、厂商原始文件解码、实际下发回执、未知执行结果对账和重试未端到端验证。不能把成功入队解释成设备执行成功。 |
| 登录提供方 | Java CaptchaController.smsCode 使用空字符串作为模板 ID；真实短信需模板配置与短信供应商，邮箱需可用发件配置。代理开关及授权修正不能替代这些配置。 |
| 地图、围栏和统计 | 5175 已接入在线地图。实车坐标标定、地址解析、可用于真实设备的地理围栏，以及车辆停运/报废状态来源和专有评分规则仍有外部依赖。模拟大屏和报表走本地 100 辆样本，不能由其页面效果推定 Java 原生统计内容完整。 |
| 容量边界 | 5175 模拟适配只读取第一页最多 200 辆的授权车辆目录；对现有 100 辆样本足够，扩容时会漏掉此页之外的样本。模拟报警汇总有 2 万条上限。原生监控先批取本部门车辆/最新遥测再组装，历史数据增长时需在目标 MySQL 数据量上做 EXPLAIN 和并发测量。 |

## Spring 要求逐项对照

| 要求 | 结果 |
|---|---|
| 配置与依赖注入 | 已有 YAML、dev/prod 和共享模块的 ConfigurationProperties，业务控制器普遍构造注入；Maven 有 local/dev/prod，未发现独立 test 配置文件。测试组 dev 不等于 Spring test profile。 |
| MVC 与数据访问 | 13 个业务 REST Controller 通过权限与不直接持有 Mapper 的结构测试；业务按 Controller、Service、Mapper、BO/VO 组织。自定义 Mapper 使用显式 SQL，基础设施也使用 MyBatis 系列。未采用 Spring Data JPA，实体关联/级联与 DataJpaTest 没有 JPA 基础可验收。 |
| 测试 | JUnit 5、MockMvc、Spring 测试上下文与 H2 事务测试已运行。业务测试未覆盖全应用 SpringBootTest 启动，已另外对实际运行的应用做 HTTP 验证。 |
| 安全与 REST | Sa-Token 会话与逐动作权限，密码使用 BCrypt；认证授权未采用 Spring Security。业务按方法区分读写，领域错误带状态码和业务码，调用方需同时检查 HTTP/业务码。原生 CORS 允许携带凭据且 OriginPattern 为 *。如对外提供原生 Java 服务，应将允许来源落实到部署配置并复验。 |
| 缓存、异步与并发 | 基础模块使用 Spring Cache；业务权限及租户查询未增加共享缓存。MVC 媒体流式响应使用独立有界执行器，核心写入保持事务；指令领取、报警版本冲突已有并发测试。遥测有租户/部门/车辆/时间索引，报警有范围时间索引。未做 100 辆每秒一条的持续写入验收。 |
| 日志、文档与监控 | 有 SLF4J/Logback、Springdoc 和 Actuator。实际 /v3/api-docs 可读，未认证 /actuator/health 返回 401。配置中 Actuator 暴露 *、health 详情 ALWAYS，另设 Basic 鉴权；尚未核实生产端点暴露清单。 |
| 迁移、构建与部署 | Maven 多模块。V001–V016 版本化 SQL 按项目约定人工执行，未发现启用 Flyway/Liquibase 的运行时依赖或迁移历史校验。已有 gbos-admin Dockerfile、MySQL/Redis Compose；本轮没有重建容器或变更认证/ORM。 |

审查结果为已核实的接口、测试和已知缺口，不是生产发布签署。复核证据为 backend051-http.json、backend051-maven.log 和 backend051-web-build.log。
