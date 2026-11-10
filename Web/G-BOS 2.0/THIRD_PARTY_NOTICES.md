# 上游代码来源

本项目采用用户已确认的 RuoYi-Vue-Plus 底座，2026-10-13 固定以下来源：

| 目录 | 上游 | 标签 | 提交 |
| --- | --- | --- | --- |
| Web/backend/ | [dromara/RuoYi-Vue-Plus](https://github.com/dromara/RuoYi-Vue-Plus/tree/v5.6.2) | v5.6.2 | 8136a0191a2258c0e1b36a8146a1c5ebc070c139 |
| Web/frontend/ | [CrazyLionCat/plus-ui](https://github.com/CrazyLionCat/plus-ui/tree/v5.6.2-v2.6.2) | v5.6.2-v2.6.2 | d0d451967676707021b9857df529c395b27e90a7 |

后端与前端分别保留上游 LICENSE 和 README。两份 LICENSE 为 MIT；没有将上游 Git 历史嵌入本项目，也没有创建本项目提交。

2026-10-14：Web/G-BOS/backend与frontend从上述已清理、分层后的本地底座派生，继续保留各自MIT LICENSE和源码作者。新Maven制品使用gbos-* / 5.6.2-gbos-SNAPSHOT防止缓存/模块冲突，Java上游包名保留；变更包括独立配置/存储/登录密钥、G-BOS登录及首页、本期仅password授权、认证检查和API记录。不包含Traccar、ThingsBoard或Fleetbase源码，学习方向不等于已引入这些产品。

选择 5.6.2 的依据：该源码保留 ruoyi-common-tenant 与租户管理；上游 6.0.0 发布说明移除了多租户，不能直接满足用户要求的租户能力复用。

初始化差异：Java 编译基线设为 21；运行配置中的上游示例凭据替换为环境变量占位符，前端示例密钥留空；暂未引入上游自动部署、数据库种子与演示脚本，不自动创建账户或数据库。上游功能仍需实际启动与租户隔离验证，不代表已交付车联网业务。

2026-10-13 按用户要求将工程迁至 Web/backend 与 Web/frontend；前端按五层整理目录及导入/资源路径，后端保留原 MVC/业务/持久化层及 Java 包名。后续升级需合并这些结构差异，不能直接覆盖。

2026-10-13 补齐运行配置清理：移除 Maven 监控凭据属性，监控/任务客户端默认关闭，邮件运行时配置为空，短信/第三方登录示例通道清空，删除 YAML 注释示例密钥；SocialProperties 默认空 Map 兼容未配置供应商。导入脚本复用清理步骤。保留公开文档、上游署名和许可；未修改原 n8n 工作流，也未执行上游 SQL。

2026-10-13 为修复 IDEA 导入后的旧 JVM 5 模型，父/BOM POM 明确 maven.compiler.release/source/target 为已确认 Java 21，.mvn/maven.config 显式传入既有 revision=5.6.2；导入脚本同步。未改变上游依赖版本、许可证或核心业务架构。

2026-10-13 本地运行使用 Web/backend/dev/sql 的 RuoYi 5.6.2 派生初始化文件，保留表结构/菜单字典，移除默认用户密码、第三方客户端和外部 OSS 记录；工作流文件保留表结构，不导入执行实例。随机本地凭据补充仅在忽略目录生成。SQL 来源同上述固定后端标签/提交，许可证仍为 backend/LICENSE。

2026-10-14按用户要求移除运行界面中的上游宣传/官网/文档跳转，将主页改为Vehicle IoT工作台，默认停用未接入的监控/调度菜单；初始化及独立开发库精确清理对应记录。上游许可、署名及来源记录保留，框架包名/内部权限模块未为品牌清理重命名。

2026-10-14 / TASK-014：G-BOS前端整套RuoYi界面复用方案被用户否定，已重写产品布局、页面、状态与路由，旧副本备份在忽略目录。只复用MIT来源的认证纯工具及后端权限/验证码基础；Traccar/ThingsBoard/Fleetbase仅参考官方功能组织，无源码引入，来源见docs/research/gbos/interface-reference.md。

2026-10-14 / TASK-016：G-BOS引入[Leaflet](https://leafletjs.com/)1.9.4（BSD-2-Clause，许可随npm依赖包保留）及@types/leaflet1.9.21（MIT）。地图业务由自有代码实现，位置/轨迹为授权合成测试数据。开发底图使用[OpenStreetMap](https://www.openstreetmap.org/copyright)并在地图显示署名；仅正常浏览视野瓦片，遵循[瓦片使用规则](https://operations.osmfoundation.org/policies/tiles/)。未复制Traccar、ThingsBoard或Fleetbase源码。

2026-10-15 / TASK-023：用户要求联网搜索威驰腾车辆图片并用于5174官网。六类产品图取自[威驰腾香港网站](https://www.wisdommotor.com.hk/zh-HK/)，原图位于其assets.wisdommotor.com.hk域名；优化为本地WebP展示图/缩略图，未修改车辆内容。版权归原权利人所有，不随代码许可证重新许可。原始URL、获取日期和校验值见[素材记录](Web/G-BOS/frontend/src/shared/gbos/vehicles/README.md)，页面提供来源入口。没有导入参考站脚本或追踪代码。
2026-10-22 / TASK-027：按用户要求先复现[AgentCockpit](https://github.com/levywang/AgentCockpit)原版视觉，引入固定提交65db66cdfdd6ab5d9b4d0e3429ab9d65135fb9ea的MIT前端源码至Web/frontend/src/presentation/reference/agent-cockpit，保留2026 Levy,Wang版权与LICENSE；逐文件哈希与适配说明随目录保存。原Canvas/CSS/五面板直接复用，修改模拟提示并提供隔离浏览器入口与仅视觉控制台；未启动原Go/Wails程序或本机监听。React/react-dom19.2.8（MIT）、esbuild0.27.7（MIT）仅用于构建独立预览，主工程仍Vue；JetBrains Mono5.2.8字体为SIL OFL1.1，许可保存于FONT-LICENSE。字体本地内嵌，构建输出同时保留上游/React/ReactDOM/字体许可。

2026-10-22 / TASK-028：在TASK-027隔离展示基础上增加自有Canvas球面/星环和流量语义适配。原MainStage源码保留，构建衍生版本修改文案、配色及粒子密度；原版产物另存original.html。陆地轮廓使用[Natural Earth公开领域数据](https://www.naturalearthdata.com/about/terms-of-use/)，固定natural-earth-vector提交ca96624a56bd078437bca8184e78163e5039ad19，文件URL/SHA与坐标/点阵处理见Web/frontend/src/shared/assets/maps/source.json及docs/traffic-operations.md；无地图SDK或外部瓦片调用。新缩略图为本地合成流量画面的截图。

## dexter-st / AI Loader

Source: https://uiverse.io/dexter-st/bright-lizard-8 . Used in the G-BOS workbench with scoped names and localized loading text.

MIT License

Copyright (c) 2026 dexter-st

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## Smooth Generating Loader
Source: https://uiverse.io/joao-canais/bitter-earwig-55

MIT License

Copyright (c) 2026 dexter-st
Copyright (c) 2026 joao-canais (João Canais)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

