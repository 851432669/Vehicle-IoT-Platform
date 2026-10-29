# Docker 接入记录

日期：2026-10-28（Asia/Shanghai）。

修改 Dockerfile：保留 Next.js standalone 多阶段构建与非 root 运行，构建/运行时关闭遥测。
修改 docker-compose.yml：使用独立项目 gbos-website-clone，生产服务 app 的容器名 gbos-website-clone-web，宿主端口默认127.0.0.1:3008，Node HTTP健康检查，unless-stopped 自动重启。开发服务改为可选 dev profile，默认本机3009，使用命名依赖/构建卷。
修改 Dockerfile.dev：使用固定Node24镜像和npm ci，明确监听0.0.0.0:3000。
修改 .dockerignore：排除本机.npm-cache与本地说明，实际构建上下文约3.02MB。
更新 README-GBOS.md：从任意PowerShell目录运行的绝对Compose路径命令，修正本机npm启动前的cd步骤。

验证：Compose配置通过；生产镜像构建通过；容器启动并健康检查通过；首页与代表图片/地图图块HTTP200；User=node，Restart=unless-stopped；启动日志无错误。开发镜像未实机验证。

本次仅部署独立的前端演示。未更改已有车联网容器/卷/网络/数据库、未对外开放端口、未接入真实后端。
