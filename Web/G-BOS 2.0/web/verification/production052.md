# TASK-052 单机部署与并发优化（2026-11-09）

用户授权先落实可执行的Nginx、部署、资源和账号并发整改。目标硅谷Ubuntu24.04、2核4GB、60GB。
状态为本机实现、构建和隔离预演完成。云端尚未部署。

## 已实施

- 修正实际gbos2-review后端Dockerfile，Java21、正确gbos-admin.jar、非root运行、G1堆/堆外/元空间预算及GC日志。
- 生产MySQL密码和Redis主机/密码支持规范GBOS2环境变量并兼容旧密码占位。连接池2–10，Redisson线程4/Netty4、连接2–12。
- 复用原有Spring Boot force异步执行器，设置核心2/最大4/队列64和20秒关闭等待。删除了预演中发现冲突的额外执行器方案，最终源码没有新造的BusinessTaskProperties。
- 账号资料与角色/岗位关联更新、授权角色、删除先锁同租户活动账号行。批量按ID排序。新增V017活动账号名唯一索引，保留软删除历史重名能力。
- 新增Node24 Linux统一网站Dockerfile，三个前端在Linux构建，禁止构建上下文包含.env/.local等私有文件。头像和模拟数据使用持久卷。
- 新增deploy/production，包括Compose、Nginx HTTP/HTTPS、secret初始化和迁移/回滚说明。Nginx静态压缩、内容指纹缓存、API no-store、来源IP限流、JSON429和监控路径屏蔽。
- MySQL/Redis/Java/网站不单独发布公网端口。生产默认资源预算和健康检查、容器日志轮转已给出。
- 当前本机8084后端已更新运行包，旧JAR备份在私有.local中。当前5175保留正常启动，未修改账号和业务数据。

## 验证结果

- Maven全反应堆package成功。业务58项、账号行锁2项，共60项，零失败/错误/跳过。
  包含真实H2锁等待/租户拒绝、Spring Boot自动执行器配置和队列饱和拒绝。
- Java21后端和Node24网站镜像均在本机Docker构建成功。
- 全套生产配置使用单独Compose项目gbos-production052-qa预演。复制测试库到新卷，
  重新生成本次密钥，Java、网站、MySQL、Redis通过健康检查。
- 使用临时自签证书测试HTTPS验证码登录200，Secure/HttpOnly Cookie、
  身份和车辆读取200，API no-store，对外actuator404。
- 静态请求gzip及immutable生效，15次突发登录类请求中8次被JSON429拒绝。
- V017仅在隔离MySQL8.4库人工应用，验证并发账号编辑均200且最终角色关联仅1组，
  改密成功、软删除后同名可重用、重复活动账号拒绝。
- 本机工作后端升级后55项只读查询分别经5175和8084成功返回，账号列表和习惯读取通过。
- 隔离环境短时观察Java约576MiB、网站76MiB、MySQL499MiB、Redis13MiB、Nginx6MiB。
  此为本机轻负载观测，不能替代云端100辆逐秒持续接入压测。

## 交付与边界

部署候选位于 P1/outputs/gbos-production-2026-11-09，
含约1.73GB gbos-images.tar、SHA256SUMS、images.txt、
production配置和V017候选迁移，无数据库快照、账号密码、证书、模拟数据或密钥。
主要说明在 Web/G-BOS 2.0/web/deploy/production/README.md。

工作库尚未应用V017，需要备份、检查活动重名后人工执行。
行锁保证服务事务串行化，未新增表单版本号，先后提交的旧表单仍是最后提交生效。
账号变更后的会话撤销失败重试尚未新增可靠补偿。
本轮没有引入独立MQ、熔断平台或新建业务缓存，不宣称已完成生产容量和实车接入。
默认限流按来源IP，共享NAT用户需要实测调整。
云端域名、CA证书、备份恢复和负载验收仍需连接目标服务器执行。
本轮未提交推送或修改发布版本。

证据位于web/verification/production052-*，保留了最终Maven、镜像构建、
网关、HTTPS和账号结果，具体构建ID见交付目录images.txt。
