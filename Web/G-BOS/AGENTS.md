# G-BOS独立业务站规则

继承根目录规则，工程边界见ADR-011。需求、进度和任务维护根docs与tasks，不另建互相冲突的知识库。

- backend：独立Spring Boot后端，gbos-admin启动，沿用Controller/Service/Mapper/Domain（BO/VO）。保留RuoYi来源与许可证，不重复实现验证码、密码锁定或租户基础权限。
- frontend：独立Vue工程；src下app、presentation、application、infrastructure、shared五层。新增页面使用既有类型化API、用户状态和请求客户端。
- 本期账号密码+图形验证码；不默认开启第三方登录、短信、邮箱、自助注册或跨站SSO，不存储用户明文密码。
- 独立数据库、Redis和运行密钥；不把旧平台凭据或会话复制到G-BOS。G-BOS业务管理员不等于指标总台管理员。
- api/contracts：自己的实际接口和验收；api/research：只读参考站证据。未调研字段/路径标为待补齐，不能把自有模拟接口写成外部已观察API。ADR-013明确允许本地合成测试数据和模拟契约，所有业务页标为模拟。
- 外部G-BOS只读，不提交导出/控制/配置/写请求，不把生产秘密、请求原文或真实业务值入库。
- 新车辆/设备接口先确认数据、租户/角色权限、异常和验收；模拟展示必须明确标识。真实字段/协议仍待确认；ADR-013的专用模拟状态表允许开发使用，默认关闭，按登录租户隔离，不污染真实业务。
- 构建产物、私有.env、.idea和.local不入库；本地私有配置在仓库根.local/gbos。
- 结束同步根docs/progress.md与tasks/current.md，接口变更同步api/contracts及根docs/api.md。
