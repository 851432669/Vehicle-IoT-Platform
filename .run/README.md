# 本地 IDEA 运行入口

启动前在仓库根目录执行 scripts/prepare-idea-run.ps1；看到IDEA_READY后再点击Run/Debug。它等待MySQL/Redis健康并释放已托管的8080，未知实例不会自动停止；Docker保持运行。

当前开发只启动 **Vehicle IoT - Dev**。它是标准 Java Application，入口 org.dromara.DromaraApplication，使用 ruoyi-admin、JDK 21、ARGS_FILE、dev profile 和本机私有环境变量。

配置位于忽略的 .idea/runConfigurations/Vehicle_IoT_Dev.xml，不共享真实密码和密钥。准备本地环境后、关闭 IDEA，再运行 scripts/configure-idea-local.py 可恢复配置及索引排除项。完整使用方法见 [本地平台](../docs/local-platform.md)。

旧 DromaraApplication - Local 没有配套本地凭据，已备份到 .local/idea-usability-*。监控/SnailJob 暂不需要启动；源码模块仍保留。
