# 当前开发任务

最后更新：2026-10-14

## TASK-010：清理上游产品与未启用后台跳转
- 状态：已完成
- 创建/更新：2026-10-14
- 用户授权：ruoyi的后台跳转没有删除，继续清理。
- 架构/API契约不变，无新业务需求。

## 范围与验收
- [x] 首页替换为Vehicle IoT工作台，导航源码/文档和通知Gitee入口移除，两个无其他引用的上游跳转组件删除。
- [x] 完整备份后精确删除菜单4官方URL及关联，117/120辅助后台菜单禁用；租户/用户/角色菜单保留。
- [x] 种子/迁移/准备脚本同步；配置示例默认后台地址为空，已有本机仅清除精确匹配的上游示例地址，许可/来源保留。
- [x] 生产构建与真实编译模块/动态路由检查通过，37项实际回归全部通过；文档与任务归档，无提交/推送。

## 实施记录与改动文件
- Web/frontend/src/presentation/views/index.vue：去除Plus/Cloud宣传及六个外部按钮，使用平台工作台；不添加虚构业务指标。
- layout/components/Navbar.vue、notice/index.vue：移除上游顶部/通知跳转。presentation/components/RuoYiGit、RuoYiDoc两个未引用组件删除，其余本地组件不改。
- monitor/admin/index.vue、monitor/snailjob/index.vue：配置为空时显示未启用，不创建外部iframe，保留将来自有后台接入能力。
- Web/frontend/.env.development.example、.env.production.example：后台URL留空；真实本机.env只改匹配默认地址的两项，其余自定义地址/密钥不覆盖。
- Web/backend/dev/sql/001-platform.sql：不再导入PLUS官网；004-disable-upstream-links.sql：精确官方URL/ID清理及辅助后台默认禁用，事务/idempotent。
- scripts/prepare-local-platform.py：生成与已有初始化文件同步清理/新增迁移；scripts/remove-upstream-links.py：私有完整备份后作用于独立开发库；verify-local-platform.py：增加实际动态路由范围检查。
- README、docs/progress.md、local-platform.md、api.md、THIRD_PARTY_NOTICES与任务索引：实际结果/来源保留/刷新方法。

## 验证结果
- npm run build:prod：退出0，生产构建通过（日志.local/platform/frontend-upstream-cleanup-build.log）；未修改Java，未重复全量后端构建。
- 真实Vite编译模块：首页/导航/通知均HTTP200且无上游跳转URL，首页包含Vehicle IoT；源码/生产JS与HTML扫描无相关网址。
- 37项经Vite代理的实际API全部通过，新增检查确认动态路由不返回上游链接和两个禁用后台组件；原加密登录/中文/权限/双租户验证及测试数据清理通过。
- 独立库：菜单4官方记录0，117/120为status=1/visible=1，四个核心菜单仍启用；用户/租户各1、OSS0，未覆盖其他业务数据。
- 新初始化：源与既有本机001均无官网种子，004迁移完全同步，配置示例后台URL为空，准备脚本保留私有凭据。
- Python语法、文档链接、可审阅文件/运行日志私有值扫描通过。许可与来源保留，暂存区为空，无提交/推送。
- 浏览器点击和视觉自动验收仍未验证；不能把模块/构建/API检查称为浏览器端到端。构建可能仍提示已有大块产物警告，不属跳转功能错误。

## 备份与交接
私有完整数据备份.local/platform/upstream-links-backup-20261014-083826.sql；本机.env修改前备份也在.local/platform，含密钥，禁止上传。
前端已HMR并因.env变更自动重启；用户IDEA后端及独立依赖未重启（不涉及Java）。旧浏览器会话需退出重登、刷新并关闭旧页签，不要求重启后端。
新任务TASK-011起，车辆/样本/权限契约待确认。重要架构与接口契约未变，无新增ADR。

## 当前观察
本地8080/5173及MySQL/Redis仍运行。前端有多处继承入口；独立库菜单4指向gitee官方，117/120仍启用未接入的监控/调度后台。只清理确定入口，不删除本地权限模块或任意用户自定义链接。

## 上一任务
[TASK-009：IDEA启动依赖健康等待](TASK-009.md)已完成。上传日志的根因是Java启动早于MySQL就绪，已增加健康/主机握手与8080保护；用户实际IDEA实例36项真实接口通过。

## 当前交接
- 用户IDEA已启动后端PID19752，监听127.0.0.1:8080；前端5173、独立MySQL/Redis保持运行。不要重复启动后端。
- 完整重启时先IDEA Stop，再执行 scripts/prepare-idea-run.ps1，看到IDEA_READY后选择Vehicle IoT - Dev Run/Debug，Docker保持开启。
- 准备脚本仅停止匹配记录的托管后端；未知8080实例只提示，不自动停止。旧托管PID13136已退出，当前IDEA实例用IDEA Stop管理。
- 36项覆盖加密登录、中文、权限、用户/缓存双租户；浏览器交互/IDEA断点/整体性能及IDE自身组件异常仍未验收。
- 操作与密码文件位置见 [本地平台](../../docs/local-platform.md)；私有数据/备份不上传。
- 新任务从TASK-010编号；车辆字段、样本、角色契约待确认，不自行开发未知业务。
- main无提交，未暂存、提交或推送。
