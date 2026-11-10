# TASK-041：悬停Logo、2.8秒短片与全站指针（2026-11-06）

状态：已完成本地实现与验证。5175运行新版，未提交、推送或更新版本；原账号、权限、车辆和模拟事实保持不变。

## 实现

1. 左上角默认使用原始SVG及蓝色渐变，不再用单色遮罩替代。仅鼠标进入品牌区域时加载电流实例，移开立即恢复原色并卸载上下文。保留blue/indigo两种悬停配色；出现时间缩短至0.28秒。触摸及系统减少动态偏好不启用电流，不影响Logo原导航行为。
2. 基于用户提供的13秒独立HTML，新增2.8秒单独编排：约0–1.02秒碎片聚合，0.52–1.14秒图标底板成形，0.98–1.56秒横版落位，1.32–1.94秒原始字标淡入，随后停留至2.8秒。删除长片逐字打字段落，非整体快放。原素材与13秒HTML未改；当前只是独立预览，没有在登录或官网强制插播。
3. 短片为自包含HTML与1920×1080、60fps、168帧、2.8秒、无声MP4（887629字节）。HTML可暂停、重播及拖动。正式预览路径/brand/motion-short/index.html，视频同目录wisdommotor-logo-short-1080p.mp4。独立文件另存于P1/outputs/wisdommotor-logo-motion-short；生成/导出脚本在web/scripts下。
4. 按用户确认实现原创黑箭头、白描边、淡蓝光圈，使用原生SVG cursor而非追踪DOM，没有帧循环、透明覆盖层或点击拦截。规范源为workspace/public/brand/platform-pointer.css；工作台构建导入、官网/登录引用同一文件，大屏构建时内联同一份CSS，以适配受限iframe。细指针设备启用，触屏保留系统行为；文本输入、禁用及忙碌状态保留语义光标。它是按用户所选外观制作，未声称使用Computer Use专有素材。

## 验证

- 完整npm run build通过：官网类型/Vite、大屏构建、工作台ESLint/类型/Next生产构建，0错误/13项既有警告。
- verification/refine041.cjs真实验证码登录；两色默认无画布、原色SVG背景/无单色mask；悬停逐帧变化，移开画布为0；减少动态时悬停仍静态。
- 落地页、登录、短片预览、工作台57条非大屏路由的全局/按钮，以及受限大屏iframe的body/canvas使用统一指针。组织、角色仍按TASK-039显示暂不开放页，并未恢复其权限。
- 文本输入cursor=text；1920/1440/390窗口顶部无横向溢出，页面错误为空。结果见refine041-results.json及同前缀截图。
- 短片加载/播放/重播并在2.8秒停止；逐帧导出168帧，已查看0.65/1.6/2.1秒构图，品牌原色和字标保留，视频可通过5175下载。
- HTTPS代理模拟：同host与Origin、x-forwarded-proto=https请求通过原同源校验并返回预期验证码400；异源请求403。未改代理信任、CSRF或会话策略。
- 检测到Downloads/cloudflare.exe版本2026.10.7。仅检查版本/帮助及转发兼容性，未开启公网隧道或把站点发布出去；公网实际连通性需用户执行命令后验证。
- 本轮不重新核验360万点、设备或所有业务写操作；没有生产性能压测。

## Cloudflare临时访问

先确保http://127.0.0.1:5175可打开。在PowerShell执行：

```powershell
& "$env:USERPROFILE\Downloads\cloudflare.exe" tunnel --url http://127.0.0.1:5175
```

保留该窗口运行。看到https://随机名称.trycloudflare.com后，把实际完整地址发给其他人，对方直接浏览器打开，不需要执行命令。根地址是落地页，后面加/login是登录，/index是工作台；仅穿透5175，无需单独开放8084。Ctrl+C停止，重新启动可能换地址；电脑和本地网页服务需要保持运行。

若本地网页已停止：另开PowerShell，进入E:/Projects/IDEA_Projects/P1/Vehicle-IoT-Platform/Web/G-BOS 2.0/web，再执行npm start。启动脚本沿用私有本机后端配置，不要求用户在主目录运行npm。

依据Cloudflare Quick Tunnels官方说明：https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/ 。用于临时开发分享；随机地址由程序输出，当前未生成公网地址。
