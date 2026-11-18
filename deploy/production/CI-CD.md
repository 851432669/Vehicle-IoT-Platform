# G-BOS 自动检查、发布与上线

最后核查：2026-11-17。当前为单机部署，不具备多副本滚动升级；重建应用和网关时可能有短暂中断。

## 当前真实状态（2026-11-17）

0.2.0已部署：https://wisdommotorg-bos.cloud-ip.cc/ 。PR #38/#39、dev-r0020/v0.2.0和Release 43991458297全部通过；发布包ZIP/33项内部摘要、发布前备份20261117T010624Z-1444143及公网验收已核对，previous保留0.1.4。100辆车/360万记录保持，MySQL/Redis未重启，账号与COS不变。详情见TASK-066及docs/releases/v0.2.0.md。

现行发布包和扫描证据存于同一私有仓库Release附件，按文末“2026-11-17 发布附件存储（现行）”操作，仍使用原SSH人工部署脚本；此前Actions artifact上传方式为历史记录。公网UI使用拦截查询响应验证，真实生产账号写入未执行；服务与真实模拟文件独立核对。

## 历史部署记录（截至2026-11-12）

- PR #30→#31、Release 43153500225完整检查和镜像扫描通过；0.1.3（531b67d90129068a8cffc7ced3b880bceea8f083）已备份并部署，公网车型点击/自然滚动、四档布局、真实登录/100车/地图、报表缓存与主动刷新、7项匿名边界通过，无页面脚本错误。数据库不迁移，账号与COS定时备份保留，0.1.2回退指针与数据库备份摘要已核对。
- 本轮前端与既有发布流程通过；详细回执见TASK-063。以下条目为前次发布的历史状态。

- 云端43.153.10.54与域名wisdommotorg-bos.cloud-ip.cc已运行经过扫描的前次Release；100辆车、360万记录及云端独立账号保留，V017已执行。
- 前次发布PR #22集成dev、PR #23合入master，Release运行42731939647完成并已实际部署；HTTPS证书有效期至2027-02-07。备份/健康/证书定时器已启用，续期演练此前因80端口不可达未通过。
- TASK-058的0.1.1已由PR #24/#25合并、Release 42763939670构建/扫描并部署，真实公网验收通过；回执见tasks/completed/TASK-058.md。
- GitHub生产环境规则未配置、未上传部署私钥；保留可信SSH人工执行已校验发布脚本。两项Spring评估仍限于已批准后端代码树/镜像，2026-12-10到期，不绕过扫描。

## 三条工作流

1. `G-BOS CI`：PR到dev/master及两分支push时执行。JDK21编译及JUnit测试，Node24前端测试/类型检查/完整构建，发布脚本与证书更新编排测试。CI只读源码，不持有部署密钥。
2. `G-BOS Release`：人工选择master启动，重新跑CI。构建应用镜像上传GHCR，Trivy检查HIGH/CRITICAL漏洞及密钥泄漏，成功后生成gbos-release发布包。其他高危问题即失败，不生成可部署包。仅使用用户批准的两项Spring当前代码评估，代码改变或到期即失效；不添加全局忽略规则。
3. `G-BOS Deploy`：人工填写成功Release的run ID，验证来源仓库、master、工作流和结果，经production环境门禁后部署原镜像digest。不会在服务器重新编译。

Action均固定完整提交SHA，版本记录在`.github/actions-versions.json`。更新依赖需要新的PR和检查。
镜像上传不代表已经上线；只有发布包生成、部署和健康检查成功才可认定完成。

## GitHub一次性设置

当前仓库远端仍是整理前结构。本次工作流依赖当前完整的`Web/G-BOS 2.0`，不能单独提交三个yml再对旧源码运行。
先审核并提交整套当前源码及清理结果到任务分支，PR合入dev检查，验收后经发布PR合入master。
主分支保护应要求PR、必要评审及`backend`、`frontend`、`delivery-tools`状态检查，禁止强推与删除。不要设置管理员绕过来代替验收。

在Settings → Environments创建`production`：只允许master部署，配置必要评审。按GitHub套餐核对可用功能：私有仓库的环境密钥需要相应付费套餐；必要评审限制也与仓库可见性及套餐相关。如果不可用，保留人工服务器发布，不把SSH密钥降级放到所有分支可用的仓库Secrets里。
参考：[GitHub环境与保护规则](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)。

production环境Variables：

| 名称 | 当前值 |
| --- | --- |
| DEPLOY_HOST | 43.153.10.54 |
| DEPLOY_USER | ubuntu |
| DEPLOY_PORT | 22 |
| DEPLOY_HOST_KEY_FINGERPRINT | SHA256:CMhfrwqrNOq/vAdMDqb6qbvtG3Xhzv9BkOeZMrJ/PSk |

production环境Secrets：

- `DEPLOY_SSH_KEY`：本机`.local/runtime/deployment/gbos-deploy`文件内容；不要粘贴到聊天或提交Git。
- `DEPLOY_KNOWN_HOSTS`：同目录`known_hosts`中已核对的主机公钥行。

CI发布镜像使用GitHub自动提供的GITHUB_TOKEN及packages:write，无需长期写入PAT。
私有GHCR镜像的服务器拉取需单独设置最小read:packages权限的凭据，在服务器交互执行`sudo docker login ghcr.io -u <GitHub用户名>`；不要把PAT写入命令历史、文档或聊天。部署命令使用现有sudo，没有将ubuntu加入Docker组。

## 服务器目录

```text
/opt/gbos/
  releases/<源码SHA>-<runID>-<attempt>/ # 公开发布包，每次发布独立目录
  shared/
    site.env                          # 站点配置
    private/{backend,web}.env          # 环境配置
    secrets/                          # 数据库、Redis和应用密钥，只生成一次
    tls/                              # Nginx读取的证书和私钥
    letsencrypt/                      # Certbot账户及续期状态，不入发布包
    acme/                             # HTTP-01验证目录
    state/                            # 发布锁及历史
    backups/                          # 数据库与文件备份，仍须配置异地复制
  current -> releases/当前版本
  previous -> releases/上一版本
```

数据库及文件卷始终使用`gbos-production`项目名。更新应用只替换backend/web/gateway，不删除或重建MySQL、Redis数据卷。
Compose文件从版本目录关联shared配置；凭据、证书、真实数据库和头像不进入GitHub artifact。

## 第一次上线

首次与日常更新分开执行，不能跳过数据、账号和HTTPS验收。下列为完整操作手册；已完成步骤以上方真实状态为准，不重复初始化现有密钥和数据。

1. 腾讯云防火墙允许TCP80/443，SSH限制管理来源；不开放3306/6379/8082/3000。DNS指向服务器。当前DNS和SSH已通过。
2. 证书工具使用Ubuntu的certbot。当前已完成一次签发，勿重复issue。新环境可以安装后执行：

   ```bash
   sudo apt-get update
   sudo apt-get install -y certbot
   sudo bash scripts/certificate.sh /opt/gbos issue example.com <联系邮箱>
   # 不提供邮箱时显式传 --no-email，届时不会收到邮箱到期提醒。
   ```

   首次issue短暂启动只包含acme目录的80端口服务器，结束自动关闭。配置保存在shared，续期通过Nginx的HTTP-01目录完成，不停止网站。
3. 下载经过扫描的gbos-release，将包放入与release.id相同的`releases/<ID>`目录。在该目录核对`sha256sum -c SHA256SUMS`。
4. 从示例复制`shared/site.env`、`shared/private/backend.env`、`shared/private/web.env`。site.env配置公网80/443和正确GBOS2_PUBLIC_URL；应用镜像以版本的images.env为准，不修改摘要对应的公开文件。
5. 使用发布中的web镜像运行init-secrets.mjs，挂载`/opt/gbos/shared:/deploy`并传`/deploy`。只适用于没有secrets的新安装，已有目录禁止重新生成。private目录700、env文件600；secrets目录700、其中单文件444供容器非root进程读取。
6. `sudo bash <版本目录>/scripts/prepare-data.sh /opt/gbos <ID>`启动独立MySQL/Redis。此时不启动应用，不开放业务访问。
7. 仅导出和导入G-BOS应用数据库，不包含mysql系统数据库、用户或权限。云端账号重置只操作云端导入的新库；先完成管理员安全密码和角色关联，再开启网站。云端账号初始凭据保存在本机忽略目录，不进入迁移日志。
8. 人工审阅数据库迁移：V017先查同租户活动重名账号，再执行唯一索引SQL。部署预检会检查索引存在；应用和发布脚本不会自动执行SQL。MySQL账号仍使用新云端secrets，不导入本机数据库用户。
9. 恢复avatars和simulation到web_data卷，校验100辆车/360万基础记录及地区一致性；恢复后再启用GBOS2_SIMULATION_ENABLED。web.env的GBOS2_CLIENT_ID需与导入sys_client一致。Redis使用逻辑库2。
10. 执行`sudo bash <版本目录>/scripts/deploy.sh /opt/gbos <ID>`。验证登录页面、验证码、数据库、Redis与真实HTTPS；成功才更新current指针。
11. 再人工验收真实登录、管理员/非管理员权限、监控/回放/统计、大屏地图、头像和导出。只通过健康探针不能代替功能验收。
12. 验收后安装版本目录的systemd文件：

    ```bash
    sudo install -m 0644 /opt/gbos/current/systemd/gbos-* /etc/systemd/system/
    sudo systemctl daemon-reload
    sudo systemctl enable --now gbos-health.timer gbos-backup.timer gbos-certificate.timer
    sudo systemctl list-timers 'gbos-*'
    ```

    用`sudo certbot --config-dir /opt/gbos/shared/letsencrypt --work-dir /opt/gbos/shared/certbot-work --logs-dir /opt/gbos/shared/certbot-logs renew --dry-run --cert-name gbos`实际验收续期。该演练尚未执行。
    Certbot参考：[官方申请与续期说明](https://eff-certbot.readthedocs.io/en/stable/using.html)。

## 后续发布、回滚与排障

后续从Actions运行Release，成功后填run ID运行Deploy。发布前拉取镜像，已运行环境先备份应用库，再替换应用。主机flock与GitHub并发队列防止并行发布。
更新失败自动恢复上一版应用与网关；数据库不自动回退。第一次启动没有上一版本，失败时保留诊断现场，不能声称已自动恢复成功。
有意回滚：`sudo bash /opt/gbos/current/scripts/rollback.sh /opt/gbos`。
当前配置不是无停机部署，也不能保证不兼容SQL可以回滚；数据库变更必须先评审前后兼容性。

定时健康检查失败会体现在systemd日志；本轮尚未接通外部告警。可查看`sudo journalctl -u gbos-health.service -n 50`。
备份每日北京时间03:30执行，校验压缩包和摘要，默认不自动删除。上线前补充异地备份目标、保留期限和空库恢复演练；60GB不能无限存放备份、binlog和镜像。
密钥与证书配置需另做加密备份，数据库备份不包含这些文件。不要执行`docker compose down -v`、全局volume prune或覆盖secrets。


### TASK-058 地图缓存（已发布v0.1.1）

网页改用同源 /map-tiles/，仅公开OSM底图，不包含车辆、账号等业务信息。新compose为gateway增加map_tiles持久缓存卷，256MiB磁盘上限、2MiB索引；业务/api/仍为no-store。web从site.env传入GBOS2_PUBLIC_URL用于稳定标识应用来源。发布时应整体应用本次web镜像和Nginx/compose配置，不能只替换前端文件；无需数据库迁移。缓存可丢弃重建，不应打进业务数据备份，也不得批量预填OSM瓦片。上游政策与当前验证边界见Web README、TASK-058记录。

## 2026-11-16 产物空间修正

普通PR、dev/master推送检查继续执行完整后端测试和打包，但不再上传每次约107MiB的中间backend-jar。仅正式Release调用CI时显式传upload_backend_jar=true，供后续镜像构建使用；该中间JAR保留1天。测试报告、扫描报告和发布包继续沿用原上传流程，未设置continue-on-error或跳过测试/扫描。

TASK-066首次CI的60项后端测试全部通过，因仓库已有约4GiB旧产物，上传测试报告被配额拒绝。旧JAR清理由用户逐项确认后执行，保留当前0.1.4中间JAR、全部发布包/报告和镜像；实际清理及重跑结果见TASK-066。

## 2026-11-17 发布附件存储（现行）

GitHub在37份旧JAR清理完成、仅剩约111MiB后，仍拒绝新Actions产物上传。为避免配额统计阻塞发布，现行流程使用同一私有仓库的GitHub Release附件，不开通付费服务，不新增长期密钥。

- CI继续完整编译和执行60项后端测试，结果进入工作流日志及Job Summary，不再上传中间JAR/测试报告副本。原有历史报告不删除。
- Release镜像job在同一批准提交重新执行Maven verify并构建镜像，保留VEX及Trivy高危/密钥扫描门禁。仅该job使用contents:write上传版本附件；不更改仓库或账号权限设置。
- 协调者先创建指向master实际合并提交的附注版本标签及Draft Release；工作流核对标签SHA及Draft状态。扫描证据和最终发布包ZIP以run ID/attempt命名，不覆盖已有附件。Docker的可选构建记录上传关闭，镜像构建摘要仍保留。
- 成功工作流日志记录最终ZIP的SHA256。download-release.sh先验证来源仓库、master、Release工作流、成功结论与提交，再从该提交读取VERSION并下载对应run/attempt附件；用可信工作流日志的摘要验证ZIP后才解压，再验证commit.txt及内部SHA256SUMS。不会仅信任附件自己提供的摘要。
- Deploy和人工发布共用download-release.sh及原publish-remote.sh，生产审批、主机指纹、备份、健康检查、失败恢复与数据卷边界不变。

例：`bash deploy/production/scripts/download-release.sh 851432669/Vehicle-IoT-Platform <成功Release run ID> <新本地目录>`。下载需要现有GitHub登录；部署仍使用原有SSH密钥。正式Release仅在检查/扫描全部通过后由协调者发布，之后执行原部署脚本。
