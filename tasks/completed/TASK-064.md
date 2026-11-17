# TASK-064 业务页面切页缓存与静态资源缓存

日期：2026-11-13，Asia/Shanghai。状态：已完成（0.1.4 已部署并通过公网验收）。

用户要求：解决切换功能页面每次都重新加载的问题，并在不改部署结构的前提下做第一批访问速度优化；随后明确要求提交 PR 并部署上线。

跟踪 issue：[#33](https://github.com/851432669/Vehicle-IoT-Platform/issues/33)。分支 `dev-b/fix/33-business-page-cache` 由 `origin/dev`（`f2f777d` 之后）切出。

## 实现

- `report-cache.ts`：容量 20→80；新增按数据稳定性分级的 TTL 与 `readStale` 过期快照读取。报表 30 秒、媒体与指令 60 秒、维保 120 秒、资产与规则 300 秒、协议 600 秒；账号、权限、报警、遥测、实时监控返回 `undefined`，始终请求服务端。
- `DataPage.tsx`：仅首次挂载读取缓存；命中直接渲染，过期则先展示旧快照并后台刷新，刷新失败保留原数据并提示；页内翻页与筛选仍以服务端结果为准。
- 保留既有安全语义：身份切换、写操作、401/403、主动查询均调用 `clear()`，晚到请求不能回填旧代次数据。
- `https.conf`：新增 `http2 on`（该行此前已由 #24 合入 dev，本次在其上叠加）、`ssl_session_cache shared:SSL:10m`、`ssl_session_timeout 1d`；`/_next/static/`、`/portal/assets/` 一年 immutable 缓存；`/api/` 与验证码接口保持 `no-store`；`/map-tiles/` 既有缓存未改动。
- 官网两张开屏图转 WebP 并替换引用，尺寸保持 2000×1200，源 JPG 确认无其他引用后删除。

## 验证（合入前）

- 缓存单测 7/7、发布工具测试 6/6、部署脚本 `bash -n` 通过。
- 生产 `nginx:stable-alpine` 镜像内 `nginx -t` 通过。
- 工作台 TypeScript、官网 Vue 类型检查通过；三端生产构建通过，0 error。
- 官网 Vitest 21 通过、3 跳过。

## 云端发布回执（2026-11-13）

### 集成与发布

- 任务 PR [#34](https://github.com/851432669/Vehicle-IoT-Platform/pull/34)：CI backend/frontend/delivery-tools 全部通过，squash 合 dev 为 `dd08516`，附注标签 `dev-r0018`。
- 发布元数据 PR [#35](https://github.com/851432669/Vehicle-IoT-Platform/pull/35)：VERSION 0.1.3→0.1.4、CHANGELOG 与 `docs/releases/v0.1.4.md`、`docs/releases/dev-r0018.md`，squash 合 dev 为 `4b4863e`。
- 发布 PR [#36](https://github.com/851432669/Vehicle-IoT-Platform/pull/36)：dev→master，merge commit `9101166`，附注标签 `v0.1.4` 与 GitHub Release。
- Release 工作流 [43374773303](https://github.com/851432669/Vehicle-IoT-Platform/actions/runs/43374773303)：5 个 job 全部 success，产物 `gbos-release` 已下载校验。

### 发布包校验

- `commit.txt` = `9101166649aaf4b65f062cac6e06cb102192a647`，与 master head 一致。
- `release.id` = `9101166649aaf4b65f062cac6e06cb102192a647-43374773303-1`，格式校验通过，包内 33 个文件。
- `sha256sum -c SHA256SUMS` 全部 OK。
- `images.env` 按摘要固定：backend `sha256:5d54e8d3…`、web `sha256:cbe55d2d…`；nginx/mysql/redis 仍为版本标签，不是摘要。
- 包内 `https.conf` 含 `ssl_session_cache`、`/_next/static/`、`/portal/assets/`，并保留 `/map-tiles/`。

### 部署

- 主机指纹与本仓库 `CI-CD.md` 记录的已校验值一致：`SHA256:CMhfrwqrNOq/vAdMDqb6qbvtG3Xhzv9BkOeZMrJ/PSk`（ED25519）。
- 发布前备份：`/opt/gbos/shared/backups/20261113T062511Z-675876`，日志 `Backup verified`。
- 替换 backend、web、gateway 三个容器，均 `Healthy`；MySQL、Redis 未重启。
- `current` → `9101166649…-43374773303-1`；`previous` → `531b67d90129068a8cffc7ced3b880bceea8f083-43153500225-1`（0.1.3），可回退。
- 脚本输出 `Deployment verified: 9101166649aaf4b65f062cac6e06cb102192a647-43374773303-1`。
- 注意：`publish-remote.sh` 退出码为 1，原因是 Windows 下 EXIT 钩子的 `rm` 被安全策略拦截（`SAFE_DELETE_INVALID_PATH`），部署本身已输出验证通过；同一原因会导致临时私钥目录残留，已在部署后手工清理。

### 部署通道故障与处理

首次部署未执行：本机出口 IP `188.253.5.100` 被服务器 `YJ-FIREWALL-INPUT` 链对 22 端口 REJECT（腾讯云主机安全下发，非 fail2ban）。表现为 TCP 可连、SSH 在密钥交换前被断开，同期 HTTPS 正常。删除规则后数十秒内被重新下发，无法完成三步 ssh/scp。最终在控制台放行该 IP 后完成部署。后续发布前应先确认该链状态，否则会在 `mkdir`/`scp` 阶段失败。

### 公网验收

| 项 | 结果 |
|---|---|
| `/login` | 200，标题「威驰腾 Wisdom Motor · 城市向前」 |
| `/api/gbos/auth/code` | 200，返回 uuid 与验证码图，`Cache-Control: no-store`（同时证明 Redis 可用） |
| `/api/gbos/gbos2/monitor/vehicles` 匿名 | 401 |
| `/api/gbos/actuator/health` | 404 |
| `/_next/static/chunks/*.js` | `HTTP/2 200`，`public, max-age=31536000, immutable` |
| `/portal/assets/wisdom-*.js` | `public, max-age=31536000, immutable` |
| HTTP/2 | 服务器本机 `curl --http2` 返回 `version=2 code=200`；本机 Windows curl 不含 HTTP2 特性，故本机探测显示 1.1 |
| 两张开屏图 | 容器内 `wisdom-24-electric-overview-DAbQcgWy.webp` 210038 字节、`wisdom-service-warranty-CJ0Cn6tC.webp` 128408 字节 |

## 限制

- 未做登录态下的浏览器切页实测与真机缓存命中率测量；缓存收益需真实账号验证。
- 本次未做静态资源 Nginx 外置、页签 keep-alive、后端与数据库结构调整。
- 部署仍为单机、有秒级中断的发布方式，`force-recreate` gateway 会短暂影响连接。
- 0.1.3 期间建立的 SSE 长连接在发布时会被断开，客户端需重连。
