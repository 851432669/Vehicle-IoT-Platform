# G-BOS 2.0 当前工程

- backend：单个Spring Boot工程，入口com.wisdommotor.gbos.GbosApplication。
- web：官网、登录、工作台和大屏，统一端口5175。
- docs：接口契约、功能对照、审查及历史验证记录。

从项目根运行Start-Gbos.ps1即可启动本机环境。
IDEA打开backend/pom.xml，使用JDK21；切换到本次归并目录后需重新加载Maven。
编译可在本目录运行build.ps1，产物backend/target/gbos-backend.jar。

当前Java端口8084，MySQL23308/gbos2_task043，Redis26381/DB2。
Docker配置集中到项目根deploy/local和deploy/production，开发容器组名gbos。
旧副本和旧前端按用户确认清单清理，Git历史、恢复包、账号和模拟数据保留。

后端详见[README](backend/README.md)，网页详见[README](web/README.md)，根目录[启动说明](../../README.md)。
历史1.0.0发布及早期多模块命令仅作历史记录，不是当前启动方式。
