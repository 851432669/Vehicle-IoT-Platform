# TASK-043验证 / 2026-10-30

发布后补注：下方为业务验收时的历史快照。当前已通过PR #20合master并正式发布[gbos2-v1.0.0](https://github.com/851432669/Vehicle-IoT-Platform/releases/tag/gbos2-v1.0.0)；验收与剩余功能边界不因发布而改变。

业务版本1.0.0；独立任务分支codex/TASK-043-gbos2-business，承接审查PR #17；业务提交58417f7已推送，[草稿PR #18](https://github.com/851432669/Vehicle-IoT-Platform/pull/18)已创建。没有合并dev/master，没有正式发布标签。当前状态为业务增量已可审查，整体原站全功能仍受剩余项限制。

## 执行结果

| 检查 | 结果与边界 |
|---|---|
| Maven Java21全量 | `mvn -o -B -pl gbos-admin -am -DskipTests=false -Dmaven.test.skip=false package`，56测试、0失败/错误/跳过，全模块BUILD SUCCESS |
| 最后MIME修复 | 认证拦截器不再给所有响应预置JSON；依赖包重新构建成功。该打包步骤跳过重复单测，随后真实登录、文件Range/ZIP联调通过；不把跳过测试计作新增通过 |
| 业务测试 | 22个事务工作流用例，另含资产/报警事务、CAS、租户隔离、两消费者竞争、CAN位序/有符号/浮点、协议引用、提醒分页/多险种、命令快照、媒体隔离、规则触发恢复 |
| HTTP契约 | 新增MockMvc验证报警/绑定ID位于R.data；13个业务控制器均纳入MVC/权限结构检查 |
| 中文注释 | 使用JDK DocTrees解析业务main/java全部函数，缺失方法注释0；未把自动生成的Lombok方法计入手写函数 |
| MySQL8.4/Redis7.4 | 专用task043新容器及数据卷；手工执行基础001/002和V001–V016全部成功。未修改现有车联网库 |
| 真实3008 BFF认证 | 验证码保持开启；RSA/AES实际登录成功；浏览器JSON无access_token；HttpOnly Cookie保存会话 |
| HTTP业务联调 | `tests/live-business.mjs` 101项通过，50类查询入口；创建/详情/偏好/习惯/报警等级/处置版本冲突、机务/协议、遥测重放去重、文件Range206和ZIP、命令批次幂等与两并发消费者领取10条互不重复，再显式标记模拟发送失败 |
| 普通角色 | UI创建仅有monitor:read的角色/用户；真实密码/验证码登录后监控200、资产查询403。仅此权限组合通过，不扩大为完整权限矩阵 |
| 前端 | 最终源代码npm run check通过：ESLint 0错误、10条既有图像/Hash导航提示；TypeScript 0错误；Next生产构建成功 |
| Docker | 从frontend-3008交付目录构建1.0.0成功；更新唯一3008容器；3009未启动 |
| 浏览器 | 独立Edge对58个实际页面入口巡检，无页面异常或业务接口错误；习惯保存通过；监控和习惯截图已查看 |
| IAM写入 | UI新增角色/用户；大于Number.MAX_SAFE_INTEGER的真实角色ID精确保存；备注回读、编辑时角色显示正确 |

早期实测失败已保留在本机日志并修复：字符串R.ok重载丢失data、认证响应头影响Range、IAM雪花ID转换为Number丢精度。一次打包因Windows运行JAR锁失败，停止本任务进程后重试成功；最终运行使用私有目录副本以释放构建产物。

## 本机运行与复跑

3008 Next容器通过同源代理连接宿主8084。独立MySQL23308、Redis26381；其他已有8082及车联网服务保留。测试资产/遥测/报警均明确SIMULATION，未向实车发送命令。

凭据、测试Cookie、应用包、容器配置与日志仅位于仓库忽略的`.local/task043-runtime`，不纳入Git。测试账号信息另存本机login.txt；不在PR/日志输出密码、会话或私钥。具体环境变量见frontend-3008/.env.example及后端application-dev.yml。

HTTP脚本从仓库根目录执行，先通过私有环境注入GBOS2_TEST_COOKIE（专用测试登录所得Cookie），设置GBOS2_TEST_ALLOW_SIMULATION=1，再运行`node "Web/G-BOS 2.0/tests/live-business.mjs"`。脚本会创建带SIM前缀的合成数据，禁止指向生产。浏览器脚本`tests/browser-business.cjs`使用GBOS2_TEST_COOKIE_FILE、PLAYWRIGHT_MODULE、CHROME_EXECUTABLE和GBOS2_TEST_OUTPUT；需要已安装Playwright。Cookie文件不入库。

未验证：生产压力/长稳、完整普通角色矩阵、跨组织业务授权、实际设备协议/实时媒体、在线地图、其他机器部署。完整剩余项见3008-剩余项.md，不能据本记录声称完整复现原站业务或生产容量。
