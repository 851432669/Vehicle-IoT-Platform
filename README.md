# G-BOS 2.0

当前使用一套Spring Boot后端和统一网页。源码均在Web/G-BOS 2.0中。

~~~text
Vehicle-IoT-Platform/
├── Web/G-BOS 2.0/
│   ├── backend/        # 单工程Spring Boot，controller/service/mapper/domain/config
│   ├── web/            # 官网、登录、工作台、大屏，统一5175
│   └── docs/           # 业务接口与审查记录
├── deploy/
│   ├── local/          # 本机数据库，Docker项目gbos
│   └── production/     # 云端部署候选
├── docs/               # 架构与设计资料
├── tasks/              # 历史任务记录
├── Start-Gbos.ps1      # 本机统一启动
└── .local/             # 私有配置、数据备份；不入Git
~~~

## 启动

在本目录运行：

~~~powershell
.\Start-Gbos.ps1
~~~

网页：http://127.0.0.1:5175/，Java后端：http://127.0.0.1:8084/。
此启动器使用本机已有私有配置；其他机器需先按后端说明准备配置和数据库。

## IDEA

打开Web/G-BOS 2.0/backend/pom.xml，SDK21，主类com.wisdommotor.gbos.GbosApplication。
本机私有运行配置G-BOS 2.0 - Local已同步。旧IDEA窗口请重新加载Maven，仍缓存旧目录时关闭窗口后重开此pom.xml。
手动运行前先执行Web/G-BOS 2.0/web/scripts/prepare-idea-backend.ps1，避免8084端口重复占用。

[后端说明](Web/G-BOS%202.0/backend/README.md) · [网页说明](Web/G-BOS%202.0/web/README.md) · [Docker目录](deploy/README.md)

## 数据与部署

本机容器只有gbos-mysql和gbos-redis两项属于G-BOS；账号和100辆车等数据保留。
模拟数据、头像和私有密钥不入Git。独立数据备份与旧源码恢复包位于.local/backups/cleanup-2026-11-09。
当前云端：https://wisdommotorg-bos.cloud-ip.cc/ 。0.1.4已部署并通过公网验收（切页分级快照缓存、TLS会话复用、指纹资源一年缓存、开屏图WebP），HTTP/2、地图与大屏验收通过，见tasks/completed/TASK-064.md。
根VERSION为0.1.4；独立产品历史标签gbos2-v1.0.0保留。正式PR与发布记录见GitHub Release。
CAN/VCU、n8n和其他独立Docker项目未改动。


当前源码以统一网站为准；历史1.0.0模拟基线发布回执见[发布记录](docs/releases/gbos2-v1.0.0.md)，本次未更改正式版本或发布标签。云端部署进度见[CI/CD](deploy/production/CI-CD.md)。
