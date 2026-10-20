# 自有认证接口

最后更新：2026-10-14

关联REQ-001/015/023、ADR-011、TASK-013。以下来自新站实际复用代码，不是外部G-BOS抓包。后端根路径/；前端开发前缀/dev-api（Vite代理后移除）。响应通常为{code,msg,data}，列表为{code,msg,rows,total}，不得只用HTTP200判断业务成功。

| 方法与路径 | 请求/响应 | 权限与处理 |
| --- | --- | --- |
| GET /auth/code | data.img：PNG Base64；uuid：一次性挑战标识；captchaEnabled可选 | 匿名，图形验证码开启，IP限流60秒10次；答案只保存在本站Redis，两分钟有效 |
| GET /auth/tenant/list | data.tenantEnabled、voList（tenantId/companyName/domain等） | 复用底座的企业选择；选择企业不等于授权，登录和后续查询继续验证归属 |
| POST /auth/login | tenantId、username、password、code、uuid、clientId、grantType=password；成功data.access_token及失效时间 | 匿名认证入口，RSA/AES传输沿用底座，验证码消费后不可复用；错误密码计数与锁定复用RuoYi；只允许password授权方式 |
| GET /system/user/getInfo | data.user/roles/permissions | 已登录，返回当前本站用户；敏感字段按上游VO隐藏 |
| GET /system/menu/getRouters | data：授权路由与meta | 已登录，未配置的上游外链与辅助后台禁用 |
| GET /system/user/list | 分页/筛选；rows/total | system:user:list及当前租户/数据权限；客户端tenantId不用于越权 |
| GET /system/user/{userId} | data：用户视图 | system:user:query及租户/数据权限，拒绝他租户资源 |
| POST /auth/logout | 无业务请求体 | 清除本站登录状态；旧Token失效 |

请求头clientid为本站客户端，Authorization为Bearer占位Token，Content-Language=zh_CN；login使用encrypt-key包装本次AES密钥，正文为加密文本。具体实现沿用frontend/src/infrastructure/http及security，不在页面复制加密算法。RSA响应配置是继承的浏览器传输协议，不替代生产HTTPS、访问控制或服务器秘密保护。

登录字段遵守PasswordLoginBody的校验（用户名2–30字符、密码5–30字符等以源码为准）；前端仅做必填与长度控制，后端仍须完整校验。图片与uuid不包含答案。密码错误返回业务失败，验证码错误/过期返回业务失败；匿名/无权限分别返回401/403类业务码（实际返回仍由继承异常处理器决定），前端显示错误并重新获取验证码。

本期不提供自助注册、SSO、短信/邮箱或第三方登录；底座保留相关源码但客户端授权和页面入口不启用。新站Redis/客户端/登录密钥、浏览器Token存储键G-BOS-Token与旧站分开。

真实验证记录见 [进度](../../../../docs/progress.md)与仓库忽略目录.local/gbos/live-validation.json；浏览器视觉/点击检查不以API验证代替。车辆/设备/实时订阅权限另行验收。
