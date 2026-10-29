# G-BOS 2.0 后端重构工程

当前为进行中的独立重构工程。目录backend保留现有认证、用户、角色、组织、租户框架；新业务位于backend/gbos-modules/gbos-business。复用的上游demo等源码不能计为G-BOS业务实现。

## 阅读入口
- AGENTS.MD：分层、中文注释、异常和版本发布规则。
- 版本控制.MD：待确认版本说明；用户确认后才能提交并推送。
- docs/功能实施对照.csv、coverage.json：65个原功能与9项客制化的实施状态和缺口。
- docs/design-source-manifest.json：实际读取设计文档和图页/连线的来源清单。
- docs/API.md、docs/验证记录.md：当前真实接口与验证边界。

## 编译
需要Java21和Maven。默认编译并运行dev标签测试，再打包应用：

```powershell
./build.ps1
# 如需使用已缓存的指定Maven仓库：
./build.ps1 -MavenRepository '你的Maven仓库绝对路径'
```

产物：backend/gbos-admin/target/gbos-admin.jar。依赖使用独立org.dromara.gbos2坐标和2.0.0-SNAPSHOT，避免覆盖旧工程的Maven制品。

## 数据与运行准备
不能将GBOS2_DB_URL指向旧站数据库。先建立独立数据库/账号，按保留来源的基础SQL准备认证表，再手工审阅执行gbos-business/src/main/resources/db/migration/V001与V002。运行数据库初始化、Redis实例和登录密钥尚未准备，应用尚未实际启动。

application-dev.yml要求GBOS2_DB_URL与GBOS2_DB_USERNAME；密码、JWT、加密和Redis变量沿用原配置键但全部改为GBOS2前缀，具体见配置文件。Redis默认端口26380，应用默认8082。不得复用旧站运行密钥或把私有配置入库。

新增权限gbos2:vehicle:list/add、gbos2:terminal:add/bind、gbos2:alarm:query/handle需在新库中明确授予；目前资源范围限定登录用户所属组织，组织子树、车辆单独授权及跨组织管理员能力尚未完成。

标准模型使用独立设计，协议/媒体适配器后续接入真实服务。当前没有假装在线的设备、发送成功的消息或执行成功的命令。

## 前端视图重绘（2026-10-28）

新增[frontend](frontend/README.md)，复用旧G-BOS认证与技术基础并按当前API重建视图；默认端口5176、代理8082。[视图与气泡按钮映射](docs/前端视图与气泡按钮.md)。18项前端测试、类型/构建及31项Chrome检查通过；测试使用合成响应，真实环境联调未验证。

## 车辆台账闭环增量

当前台账已接入详情、编辑、删除、筛选及CSV导入导出；请先按[台账实施说明](docs/车辆台账实施说明.md)应用V003审计表并授予新增权限。后端24项、前端28项及Chrome40项检查通过，真实环境联调仍待完成。
