# G-BOS 3008 / 1.0.0

基于用户已有ai-website-cloner-template复刻站接入GBOS2业务，保留模板MIT许可与原有界面结构。此目录为3008交付源码，旧frontend目录为5176原型，不需要同时运行。3009不启动。

Node24：`npm ci`、`npm run check`。开发前先进入本目录，执行`npm run dev -- --port 3008`；不要在用户目录执行npm。

Docker：把.env.example复制为私有.env，填写独立后端URL/客户端ID/请求加密公钥/响应解密私钥，再执行`docker compose up -d --build`。容器访问宿主后端使用host.docker.internal。源码、构建上下文不包含私有.env。生产需HTTPS；Cookie按实际协议启用Secure。密钥仅注入服务器环境，不使用NEXT_PUBLIC变量。

GBOS2_API_URL为空时保留原演示模式；配置后全部业务读取后端，失败不能退回模拟成功。用户/角色/组织复用已有IAM。后端准备和限制见../docs/API-3008.md和../docs/3008-剩余项.md。

来源：JCodesMore/ai-website-cloner-template（MIT），本机3008基线40fb4dd00ee7dc87096429a77d57ba970bca1d41；界面/缓存图素材沿用已授权本地克隆资料，第三方商标与素材版权仍归原权利人，不以MIT重新许可。
