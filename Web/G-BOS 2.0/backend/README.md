# G-BOS 后端（单个 Spring Boot 工程）

当前源码为单一 Maven JAR 工程，JDK 21 / Spring Boot 3.5.15 / MyBatis-Plus。
实际路径：E:/Projects/IDEA_Projects/P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/backend。
本目录是唯一当前后端，旧副本已清理。

~~~text
backend/
├── pom.xml
├── Dockerfile
├── dev/sql/                         # 基础 SQL，审阅后手工执行
└── src/
    ├── main/java/com/wisdommotor/gbos/
    │   ├── GbosApplication.java     # 唯一应用入口
    │   ├── controller/              # HTTP 请求和响应
    │   ├── service/                 # 业务、权限、事务
    │   ├── mapper/                  # 数据库操作
    │   ├── domain/                  # 实体、BO、VO
    │   ├── config/                  # 业务 Bean 配置
    │   └── common/                  # 共享认证、租户、缓存等基础设施
    ├── main/resources/
    │   ├── application*.yml         # 环境配置
    │   ├── mapper/                  # MyBatis XML
    │   └── db/migration/            # 业务迁移 SQL，启动不自动执行
    └── test/java/                   # 业务、分层、并发与权限测试
~~~

每层先按 business、system、auth 区分，再按 fleet、alarm、account、organization 等领域细分；BO/VO位于所属领域的 bo/vo 子包。
[完整分包说明](../docs/后端分包说明.md)。
Controller 调用 Service，Service 调用 Mapper；BO/VO 位于 domain 下。
common 是同一工程内的共享包，没有 common/admin/extend/modules 子工程。
保留认证和租户底座的许可证与作者信息；不再依赖代码生成器、任务调度后台、流程设计器模块。

## 在 IDEA 启动

1. 打开本目录 pom.xml，等待 Maven 导入，Project SDK 与 Maven Runner 均设为 JDK 21。
2. 本机已有私有运行配置 G-BOS 2.0 - Local。主类为 com.wisdommotor.gbos.GbosApplication，使用模块 gbos-backend。
3. 在统一网站目录执行 scripts/prepare-idea-backend.ps1，启动 MySQL/Redis 并释放网站代启的 8084。
4. 再在 IDEA 运行上述主类。网站仍使用 http://127.0.0.1:5175。

私有运行配置包含本机环境变量，未加入 Git；其他电脑需独立配置。
使用 dev profile，GBOS2_PORT=8084；MySQL URL 为
jdbc:mysql://127.0.0.1:23308/gbos2_task043，用户名/密码按自己环境配置。
Redis 本机端口 26381；本次领域分包使用逻辑库 2，避免读取旧包名的序列化缓存。
数据库密码、Redis 密码、JWT/RSA 和客户端配置须配套，不能只填写数据库连接就省略登录配置。
详见 application-dev.yml、application.yml 和统一网站 workspace/.env.example。

## 构建及运行

在本目录，使用 JDK 21：

~~~powershell
mvn package '-Dgroups=dev' '-Dmaven.test.skip=false' '-DskipTests=false'
java -jar target/gbos-backend.jar --spring.profiles.active=dev
~~~

先配置私有环境变量并准备 MySQL/Redis，再运行 JAR。
也可在上级目录执行 build.ps1；默认运行测试，-SkipTests 才显式跳过。
产物为 target/gbos-backend.jar，Docker 构建上下文就是本目录。
prod profile 的数据库、Redis、连接池与线程预算见 application-prod.yml。
本次未执行工作库迁移，V017 唯一索引仍须检查数据、备份后人工应用。

## 运行边界

本工程提供 Java 原生业务接口；统一网站仍有同源 BFF，承载会话代理、
账号界面适配、头像文件和历史模拟库读取。本次结构迁移没有将这些业务搬入 Java，
也没有新增 Spring Security、JPA、MQ 或微服务。既有 Sa-Token 与 MyBatis-Plus 认证/数据访问保持兼容。

上游 MIT 许可证见 LICENSE，原作者注释保留。迁移记录见上级 docs/TASK-054-MVC.md。
