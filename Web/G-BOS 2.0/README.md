# G-BOS 2.0 后端重构工程

1.0.0已于2026-10-30发布：[下载与版本说明](https://github.com/851432669/Vehicle-IoT-Platform/releases/tag/gbos2-v1.0.0)，提供后端JAR、3008前端源码包与SHA256。当前为模拟数据基线，剩余功能和运行准备见[RELEASE.md](RELEASE.md)。

2026-10-30：3008交付源码已纳入[frontend-3008](frontend-3008/README.md)，使用同源代理连接MVC业务后端。最新入口/接口、迁移与限制见[当前契约](docs/API-3008.md)、[剩余项](docs/3008-剩余项.md)。下方保留前期增量历史，不代表当前仍未启动或只存在基础接口。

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

产物：backend/gbos-admin/target/gbos-admin.jar。依赖使用独立org.dromara.gbos2坐标和1.0.0，避免覆盖旧工程的Maven制品。

## 数据与运行准备
不能将GBOS2_DB_URL指向旧站数据库。先建立独立数据库/账号，按保留来源的基础SQL准备认证表，再手工审阅执行gbos-business/src/main/resources/db/migration/V001与V002。运行数据库初始化、Redis实例和登录密钥尚未准备，应用尚未实际启动。

application-dev.yml要求GBOS2_DB_URL与GBOS2_DB_USERNAME；密码、JWT、加密和Redis变量沿用原配置键但全部改为GBOS2前缀，具体见配置文件。Redis默认端口26380，应用默认8082。不得复用旧站运行密钥或把私有配置入库。

新增权限gbos2:vehicle:list/add/query/edit/remove/import/export、gbos2:terminal:list/add/query/edit/remove/bind、gbos2:alarm:list/query/handle需在新库中明确授予；目前资源范围限定登录用户所属组织，组织子树、车辆单独授权及跨组织管理员能力尚未完成。

标准模型使用独立设计，协议/媒体适配器后续接入真实服务。当前没有假装在线的设备、发送成功的消息或执行成功的命令。

## 前端视图重绘（2026-10-28）

新增[frontend](frontend/README.md)，复用旧G-BOS认证与技术基础并按当前API重建视图；默认端口5176、代理8082。[视图与气泡按钮映射](docs/前端视图与气泡按钮.md)。18项前端测试、类型/构建及31项Chrome检查通过；测试使用合成响应，真实环境联调未验证。

## 车辆台账闭环增量

当前台账已接入详情、编辑、删除、筛选及CSV导入导出；请先按[台账实施说明](docs/车辆台账实施说明.md)应用V003审计表并授予新增权限。后端27项、前端28项及Chrome40项检查通过，真实环境联调仍待完成。

## 按钮对齐增量（2026-10-29）

面向 `http://localhost:3008/` 复刻站的按钮盘点补齐终端分页查询/详情/版本编辑/引用保护删除与报警分页筛选列表，删除未使用的车辆分页死代码并统一终端创建trim规则；逐项判定与未对齐原因见[按钮对照](docs/前端按钮与后端接口对照-3008.md)。请先按[接口说明](docs/API.md)应用V004终端审计表并授予新增权限。后端27项测试及完整打包通过，真实MySQL/HTTP联调未验证。

## 1.0.0 审查整改
[审查报告](docs/1.0.0-审查报告.md)与[逐动作缺口](docs/1.0.0-逐动作缺口.csv)。用户已授权提交PR；全功能与真实联调仍未完成。新增V005索引必须在独立业务库手工审阅执行。
