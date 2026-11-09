# TASK-054 单工程 MVC 后端迁移（2026-11-09）

状态：已完成本机源码迁移与验证。用户明确选择单个 Spring Boot 工程，按 controller/service/mapper/domain/config 分包。

## 实施结果

- 实际源码：P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend。单一 pom.xml，标准 src/main、src/test；无 Maven 子模块。
- 主坐标 com.wisdommotor:gbos-backend:1.0.0，主类 com.wisdommotor.gbos.GbosApplication，JDK21 / Boot3.5.15。
- Controller、Service、Mapper、Domain、Config 直接分包，各层按 business/system/auth 区分；common 仅为同工程共享基础包。
- 保留认证、租户、账号、车辆和必要基础能力。移除未接入本工作台的生成器、调度后台、流程设计器源码和依赖，删除不再使用的流程契约/DTO/初始化SQL、WAR启动器及配置项。
- 合并自动配置注册、XML Mapper 和资源；同步 MyBatis 扫描、OpenAPI 分组、日志包名、主类及注解生成引用。37个保留控制器的HTTP映射与迁移前逐项比对一致。
- 沿用现有 Sa-Token 和 MyBatis-Plus，没有为目录调整改换认证/ORM，也没有新增异常包装或重复校验。
- TASK-052 的账号事务行锁、唯一索引候选、有界异步/媒体执行器、连接池和资源预算保留。
- 更新统一 build.ps1、backend 根 Dockerfile、IDEA 私有运行配置、网站部署说明。prepare-idea-backend.ps1 修正无健康检查容器的就绪判断和进程匹配表达式，已实际运行。
- 保留MIT许可证、原作者注释和人工SQL迁移方式。

## 验证

- 通过上级 build.ps1 在正式源码位置完成package：60项测试，失败0、错误0、跳过0。
- MVC边界测试已按新的 mapper.business 包适配；结构检查确认554个生产Java源文件（含package-info）、37个控制器映射一致、无旧模块目录。
- 最终Java21 Linux镜像构建成功，gbos-backend:mvc054，镜像ID见部署包images.txt。
- 本机8084运行新JAR，5175真实验证码登录及55组业务查询经同源代理和原生接口全部200，开发OpenAPI仍包含74个/gbos2操作。
- 隔离Compose环境以最终镜像再验证HTTPS登录、Secure/HttpOnly Cookie、身份/监控查询、API no-store及外部actuator404。
- 隔离库55组查询经两端全部200；账号创建、并发编辑、角色关联唯一、改密、删除后同名重用及重复账号拒绝通过。
- 短信/邮箱未配置时继续503 LOGIN_METHOD_DISABLED，未伪报可用。
- IDEA配置XML解析及准备脚本验证通过；未在IDEA界面手动点击Run/Debug。

## 运行与回滚

本机端口仍为网站5175、Java8084、MySQL23308、Redis26381。
包名迁移后缓存中的Java类名不兼容，因此使用独立Redis逻辑库1（GBOS2_REDIS_DATABASE），保留DB0，不清空旧状态。需要重新登录。
旧源码保留于gbos2-review/.local/backend-before-mvc054，旧运行包与配置保留于web/.local/backend-before-mvc054.jar及backend-launch-before-mvc054.json。
回滚应暂停当前后端，配套恢复旧JAR/环境和Redis DB0；不得让两套版本同时处理相同工作库写入。
本轮未自动执行工作库SQL；V017仍需备份/重名检查后人工应用。隔离库此前已应用V017，仅在隔离库进行账号写验证。

新版部署候选：P1/outputs/gbos-mvc-2026-11-09，含完整镜像、单工程JAR、SHA256和production配置；此前production052交付保留作迁移前历史。
本机QA容器验证结束后停止，卷保留；网站5175和Java8084继续运行。

## 边界

网站仍有Node BFF，承载同源会话代理、账号界面编排、头像和历史模拟库读取；本次未把它们改写为Java。
未连接腾讯云部署，未宣称完成生产吞吐、实车协议或所有写动作验收。没有引入MQ、JPA、Spring Security或新微服务。
未提交/推送、修改发布版本或移动其他G-BOS/总台工程。A/B原任务状态不变。

证据在统一网站web/verification/mvc054-*：正式构建、结构比对、镜像构建、本机/隔离HTTP、HTTPS及账号结果。
