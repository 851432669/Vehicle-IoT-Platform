# 官网与登录模块

本模块属于 [G-BOS统一站点](../README.md)，Vue 3 + TypeScript + Vite + GSAP，保留 app、presentation、application、infrastructure、shared 五层目录。

从上级 web 目录运行 npm run setup、npm run build、npm start，浏览器统一使用5175；无需另起本模块服务。品牌官网为 /，登录为 /login，车型详情为 /vehicles/:id；独立 /vehicles 目录已按用户要求删除。

登录通过同源 /api/gbos 代理与 HttpOnly 会话接入业务后端；浏览器不存储Token或私钥。手机号和邮箱方式只有在真实服务配置完成后才启用。MIT许可与原素材来源保留。
