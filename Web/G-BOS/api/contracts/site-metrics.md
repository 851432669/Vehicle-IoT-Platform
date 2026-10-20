# 两站汇总流量契约

最后更新：2026-10-14。ADR-012 / REQ-018 / TASK-014。

5173/8080是总台，5174/8081是G-BOS独立业务网站，各自数据库、Redis、业务密钥与会话分开。总台不代理G-BOS业务接口，不将账号Token传递给子站。

- GET G-BOS `/ops/metrics`：仅专用`X-Site-Metrics-Key`可读，无凭据/错误凭据返回HTTP403；业务Bearer不代替此凭据。默认未配置时关闭。
- GET 总台 `/ops/sites/gbos`：总台登录并具有`ops:site:view`权限；总台服务以专用指标密钥获取上游汇总，以自己的白名单VO重新序列化，不透传原始响应。未登录/无权限拒绝。
- POST G-BOS `/ops/traffic`：本地Vite服务端以不同的`X-Traffic-Ingest-Key`提交`status/responseBytes/elapsedNanos`，总台的只读指标密钥不能写入采样。字段有范围校验。
- 返回白名单：siteId、sampleStartedAt、collectedAt、requests、responseBytes、statuses2xx/4xx/5xx、meanLatencyMs、uptimeSeconds、frontendRequests、apiRequests。

统计当前G-BOS进程启动以来的累计数据，重启清零；不是历史持久化或计费统计。前端GET页面/静态资源通过本地Vite尽力采集，失败时丢弃、不阻塞网站；/dev-api只在后端计数，避免双算。WebSocket/SSE长连接、健康/指标读取和采集请求不计入。响应字节是应用输出，非网卡/压缩后带宽；HTTP状态与业务R.code分开，不将R.code错误统称HTTP5xx。生产反向代理/历史窗口/监控持久化另行设计。

任何车辆标识/坐标/轨迹/遥测、租户/用户、原始URL/查询参数、请求头/正文、Cookie/Token、AI/报告/收件人均不进入指标DTO或采集请求。凭据只保存在忽略的本地服务配置，不能进入浏览器.env公开变量或前端产物。
