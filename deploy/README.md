# Docker 部署目录

- local：当前开发依赖，Compose项目gbos，仅MySQL和Redis；Java用IDEA或本机JAR运行，网站5175。
- production：Nginx、网站、Java、MySQL和Redis的云端部署候选，尚未部署腾讯云。

当前本机一键启动使用项目根Start-Gbos.ps1。
不要混用local和production的数据卷与密钥；production需独立准备私有配置和HTTPS。
CAN/VCU、n8n和其他保留服务不归本目录管理。
