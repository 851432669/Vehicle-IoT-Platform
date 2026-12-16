# 上线前镜像检查与适用性评估

核查日期：2026-11-10。原始扫描及复查报告保存在本机忽略目录`.local/cicd057`，不包含在发布包中。正式Release仍需重新扫描实际镜像digest。

## 已处理

- 后端初始HIGH/CRITICAL共25条，镜像密钥泄漏0项。修复Jackson、Netty、Undertow、Guava、Bouncy Castle、Fastjson依赖及基础系统包；删除没有启用的Fory依赖及注释，不改变现用JSON Redis序列化。
- 更新后60项后端测试通过；镜像复查剩下两项Spring Framework告警，其他23条不再出现。
- 前端初始47条，包括Next、Sharp和随Node镜像携带的npm/系统工具。Next升级16.4.1、Sharp0.35.5，移除运行镜像不需要的npm/corepack；最终使用Node24 Alpine运行镜像，前端HIGH/CRITICAL及密钥泄漏均为0；原生Sharp图像处理、7项公开页面/资源检查通过。镜像由332599146降至274836848字节。未通过扫描不能发布。

## 两项Spring告警：已批准的本次代码评估

当前使用Spring Boot3.5.15 / Spring Framework6.2.19。扫描器按依赖版本报告两项严重告警；官方对其有具体触发条件，并非安装该依赖就能直接证明本应用可利用。

| 告警 | 官方条件与本次代码检查 | 当前判断 |
| --- | --- | --- |
| CVE-2026-47884 | 使用XsltView，且存在让Spring推导视图名的`/**`视图映射。本项目控制器为REST响应，网页由独立Node/Vue提供；源码无XsltView、XsltViewResolver或相关视图配置。 | 当前未发现触发路径；依赖版本仍处受影响范围 |
| CVE-2026-47890 | 经SSE发送视图片段，且攻击者能控制向其他用户发送的内容。项目SseEmitterManager发送字符串消息和心跳注释；没有FragmentsRendering或SSE视图片段渲染。 | 当前未发现触发路径；依赖版本仍处受影响范围 |

检查位置：`backend/src/main/java/com/wisdommotor/gbos/controller/auth/IndexController.java`、整个controller/config目录、`common/sse/core/SseEmitterManager.java`。拦截器方法签名中的ModelAndView不代表创建或渲染XSLT视图。

官方原始依据：[XsltView公告](https://spring.io/security/cve-2026-47884/)、[SSE视图片段公告](https://spring.io/security/cve-2026-47890/)。官方6.2分支修复6.2.20需要商业支持，开源修复从7.0.9提供；不能把Spring7直接混入当前Boot3以强行消除版本告警。

可选后续方案：

1. 经用户确认当前评估后，为本项目、特定组件版本及本次镜像生成有证据的适用性说明，并设置复核期限；引入XSLT/SSE视图片段或更新组件版本后必须重评。保留原始扫描报告，其他漏洞仍阻止发布。
2. 单独规划Spring Boot4 / Spring7及相关数据源、权限、文档组件迁移，再进行完整联调。这是平台升级，当前没有擅自实施。

2026-11-10用户已明确选择按本次评估限期放行。security/approval.json绑定后端Git树58e31d6dcda702658b241a1d32b5f2ea200fc4e8，2026-12-10到期；任何后端代码或配置变动均要求重新核查。发布时生成实际镜像digest及Spring6.2.19子组件限定的OpenVEX，随发布包校验保存；不使用全局忽略或ignore-unfixed。真实本机摘要仓库集成测试已证明两项限定生效，其他高危依然失败。前端没有使用该评估。

2026-11-18 复核 0.3.0 候选版本。后端 Maven 配置、SSE 实现和 MVC 视图配置与已审查版本一致。CAN 接口返回 JSON，异步提交使用 `DeferredResult<ResponseEntity<R<Integer>>>`，源码未出现 XSLT 视图或 SSE 视图片段。用户确认沿用这两项评估。发布配置绑定至后端树 `df46b02628e743e1f2f0ce302d24ec0ffeda68aa`，截止时间仍为 2026-12-10 00:00 UTC。

2026-11-30 复核 0.6.1 候选版本。后端仅新增 `ReportController#vehicleProfile`（`POST /gbos2/reports/vehicle-profile/query`，受 `@SaCheckPermission("gbos2:report:read")` 保护，返回 `R<Map<String, Object>>` JSON）及相关聚合查询 `ReportService` / `AlarmEventMapper` / `TelemetryMapper`；后端依赖版本、SSE 实现与 MVC 视图配置均未变化，源码仍未引入 `XsltView`、通配视图映射或 SSE 视图片段。经用户确认沿用原两项限期评估（`2026-12-10T00:00:00Z` 到期），`approval.json` 绑定至后端树 `dbb795659b35df5a73bf06d9ae631ff027f147d0`。

2026-11-30 复核 0.6.2 候选版本。后端仅优化 `TelemetryMapper#mileageTrend`（改用单趟区间读取并在应用侧按车分拣增量统计）及 `CanSecondPipeline#query`（并发预取 COS 秒级归档对象），未改动控制器路由、依赖版本、SSE 实现或 MVC 视图配置，源码仍未引入 `XsltView`、通配视图映射或 SSE 视图片段。经用户此前确认的同一两项限期评估继续沿用（`2026-12-10T00:00:00Z` 到期），`approval.json` 绑定至后端树 `ecde1f27a3daa1c395bcbf7b2209716e50cf1ffd`。

### 2026-12-01 · G-BOS 0.8.0

项目所有者批准将两项现有评估重新绑定至本次后端代码树，到期日仍为 2026-12-10（UTC）。
工单与消息业务接口返回 JSON。新增消息 SSE 通道发送固定的刷新提示及连接注释，源码中未使用 Spring 视图片段渲染或 XsltView。

### 2026-12-03 · G-BOS 0.9.0

项目所有者确认继续采用两项现有限期适用性评估，截止时间保持 2026-12-10 00:00 UTC。新增账号申请、烧录记录和问题工单控制器均返回 JSON。Spring 依赖、SSE 实现和 MVC 视图配置沿用已发布版本。评估绑定后端树 `7a00c0319ade33dd68e8ac5b87bee414def1c15b`。

### 2026-12-08 · G-BOS 0.10.0

项目所有者确认将原两项限期适用性评估绑定至本版后端代码树 `802e56ae0950344994149ecc3c3cb4a74d66177a`。Maven 依赖、SSE 实现和 MVC 视图配置沿用 v0.9.0。复核新增控制器与现有配置，未发现 XSLT 视图、可推导名称的通配视图映射或 SSE 视图片段。有效期仍至北京时间 2026-12-10 08:00，正式镜像继续执行完整扫描。

### 2026-12-08 · G-BOS 0.10.1

基于本次用户授权的后端树 `ace03f08e7d08f018bab924a31eab7fa9413ba83` 复核：仅新增 `gb2_original_signal_minute` 的 COS 落盘/回读（复用既有 `CanArchiveStorage` / `S3AsyncClient`）与迁移脚本 `V033`、`V030` 字符集修正；Maven 依赖、Controller 路由、SSE 实现与 MVC 视图配置均沿用 v0.10.0，未引入 XSLT 视图或 SSE 视图片段。两项 Spring 适用性评估继续绑定至该后端树，到期时间仍为北京时间 2026-12-10 08:00。

### 2026-12-08 · G-BOS 0.10.2

仅调整 `OriginalSignalObjectKey` 的 COS 键前缀与对应单元测试为 `prod/telemetry-can/original-history/v1/`（后端树 `1e46856a0ac557b66190b930f8b72cca60e0db33`）。Maven 依赖、Controller 路由、SSE 实现与 MVC 视图配置均无变化。两项 Spring 适用性评估绑定至该后端树，到期时间仍为北京时间 2026-12-10 08:00。

### 2026-12-09 · G-BOS 0.10.4

基于本次用户授权的后端树 `54b486100b8b7b5a731aa0407c58f3d5d2f27aac` 复核：仅优化 `CanArchiveConfiguration`（Netty 并发配置）、`OriginalHistoryMapper` / `OriginalHistoryService`（有界信号量 COS 流水线并发读写与无符号秒偏移读取）、`AlarmEventService`（支持 `orig-fault` / `orig-alarm` 单条事件详情反查，复用既有权限隔离）及 `ReportService`（统一事件 ID 分隔符并跳过重复子系统扫描）。Maven 依赖（Spring Boot 3.5.15 / Spring Framework 6.2.19）、Controller 路由、SSE 实现（`SseEmitterManager`）与 MVC 视图配置均无变化，未引入 `XsltView`、通配视图推导或 SSE 视图片段渲染。项目所有者确认将两项既有 Spring 适用性评估（`CVE-2026-47884` 与 `CVE-2026-47890`）绑定至本版后端树，到期时间仍为北京时间 2026-12-10 08:00（`2026-12-10T00:00:00Z`），正式镜像继续执行完整漏洞与密钥扫描。

### 2026-12-09 · G-BOS 0.10.5

项目所有者确认将两项既有 Spring 适用性评估绑定至后端树 `eea13390cb6d91fdf34ecabae54b61374a156e71`，到期时间仍为北京时间 2026-12-10 08:00。上位机密码找回新增 JSON 接口、服务、存储和 V034。Spring 依赖、MVC 视图配置及 SSE 发送内容与 v0.10.4 一致。新增路由未引入 XSLT 视图或 SSE 视图片段，正式镜像继续执行完整漏洞与密钥扫描。

### 2026-12-10 · G-BOS 0.10.6

经项目所有者确认，复核后延续两项限期评估至北京时间 2026-12-11 08:00。后端树仍为 eea13390cb6d91fdf34ecabae54b61374a156e71。本版报告区布局和上位机下载入口均在 Next.js 工作台实现。Spring MVC 依赖、视图配置、控制器以及 SSE 字符串通知与注释保持已审阅版本。正式镜像继续完整扫描。

### 2026-12-10 · G-BOS 0.10.8

经项目所有者确认，将两项既有 Spring 适用性评估（`CVE-2026-47884` 与 `CVE-2026-47890`）续期绑定至后端树 `eea13390cb6d91fdf34ecabae54b61374a156e71`，新到期时间为北京时间 `2026-12-17 08:00`（`2026-12-17T00:00:00Z`）。本次仅在 Next.js 工作台扩展上位机差分补丁下载白名单，后端 Maven 依赖、Controller 路由、SSE 实现与 MVC 视图配置与 v0.10.7 完全一致，未引入 `XsltView`、通配视图推导或 SSE 视图片段渲染；正式镜像继续执行完整漏洞与密钥扫描。

### 2026-12-10 · G-BOS 0.10.9

项目所有者确认按最终固件库代码范围发布，两项既有评估保持北京时间 2026-12-17 08:00 到期。已批准的后端树为 9119f6298ff4e61588e16f5c05c1f64ff4ab56bc。正式包装树为 5fcb34108ce479e9fa2bec076f2f480bced14c71，仅增加既有隔离业务测试的 Spring 装配调整，src/main 与 Maven 依赖逐项一致。新增固件和组织接口返回 JSON。复核未发现 XSLT 视图、隐式通配视图映射或 SSE 视图片段。正式镜像继续执行完整漏洞与密钥扫描。

### 2026-12-14 · G-BOS 0.10.11

所有者批准将两项 Spring 评估绑定至 ed884f15ab8600be14fcd859bec46cae29852cb4，北京时间 2026-12-17 08:00 到期。后端仅调整报告、采样服务和测试。复核依赖、视图映射和 SSE 实现，未引入 XSLT 视图或 SSE 视图片段。正式镜像执行完整扫描。

## 2026-12-16 v0.12.0

业主确认两项 Spring MVC 适用性评估绑定 af5c0774ee3fa52cb57aba7535308eb5f468a93c，有效期仍至北京时间 2026-12-17 08:00。相对 v0.10.11 仅新增返回 JSON 的信号窗口接口和信号计算、归档读取与测试。未更改 MVC 依赖、视图映射或 SSE，未引入 XsltView、FragmentsRendering。仍执行正式镜像扫描。
