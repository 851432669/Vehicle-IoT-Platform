# TASK-056 MVC各层按业务领域细分（2026-11-09）

状态：已完成。用户要求减少单包代码文件数量、提高定位与阅读效率；保留单工程MVC架构。

## 改动

- Controller、Service、Mapper、Domain各层在business/system下继续按领域分包。
- 车辆业务采用fleet、asset、alarm、telemetry、command、geofence、maintenance、media、monitoring、protocol、report、rule、document、support、advice等职责名称。
- 系统采用account、organization、permission、tenant、dictionary、configuration、client、notification、storage、social、audit、monitor等领域；仅保留原有workflow接口适配，不恢复流程设计器。
- 业务实体、BO、VO按领域聚合，例domain/business/fleet/bo及domain/system/account/vo。系统接口/实现同域归类，不再堆在一个全局impl包。
- common/core下DTO、登录模型、服务接口、工具按用途细分，Excel监听、结果、合并、选项按职责分组；小型包保持原样。
- 300个类（含测试）重新定位；当前生产代码每个叶子包最多8个Java文件，大部分业务包1–6个。
- MyBatis XML按Mapper领域同步归类，更新namespace、实体/VO、MapStruct目标及自动装配引用；继续沿用根包递归扫描。
- 保留全部类与业务实现，未新增业务判断、异常包装、数据库迁移或Maven模块。

## 缓存和运行

Redis使用带类型的JSON序列化，部分缓存与会话含完整类名。分包后启用空的逻辑库2，保留DB0/DB1，未清空Redis或数据库。
本机IDEA私有运行配置、JAR启动配置、dev/prod默认属性及生产示例已同步GBOS2_REDIS_DATABASE=2，更新后需重新登录。
检测8084由本项目记录的后台JAR运行后，仅重启该JAR以验证新结构；没有停止IDEA实例。
当前5175网页和8084后端继续可用。IDEA仍打开同一pom.xml和同一GbosApplication主类。
若需在IDEA接管运行，仍使用prepare-idea-backend.ps1释放本项目后台8084，再运行IDEA配置。

## 验证

- 559个非package-info源码（548生产类与11测试）在包声明/导入/完整类名映射归一化后，方法体逐项一致。
- 37个控制器/异常边界源码的HTTP映射注解逐项一致，运行OpenAPI仍有74个/gbos2操作。
- 干净Maven构建成功：60项测试，0失败/错误/跳过，所有生产及测试均编译。
- 最终JAR无移动前旧类残留，源码和资源无旧完整类名引用；包文件数量检查最大8。
- 新运行包真实验证码登录、账号列表、习惯读取，以及55组业务查询经同源代理和Java原生接口全部通过。
- 官网/登录/工作台/大屏4页及14个静态资源全部200。
- 原有账号锁、事务、权限、异步和响应测试继续通过；短信/邮箱未配置时继续禁用，不伪报可用。

## 记录与边界

详细目录职责见Web/G-BOS 2.0/docs/后端分包说明.md。
证据见web/verification/packages056-structure.json、packages056-clean-build.log、packages056-http.json和packages056-pages.json。
源码恢复包、完整移动映射和旧私有配置位于.local/backups/TASK-056，不入Git；备份包含私有配置，不公开。
此前outputs/gbos-mvc-2026-11-09为TASK-054旧分包的部署候选；本轮没有重建/覆盖该历史镜像包，新部署须由当前源码构建并使用逻辑库2。
没有提交推送、改版本或部署云端。原接口、数据库数据和CAN/VCU/n8n服务保持原状。
