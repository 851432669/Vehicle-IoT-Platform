# TASK-036：G-BOS车辆详情总览（只读模拟数据）

- 创建日期：2026-10-24
- 最后更新：2026-10-24
- 状态：已完成（待PR审查）
- 负责人：ZCode A（dev-a/feat/6-vehicle-overview）
- 关联需求：REQ-025/026
- 关联决策：ADR-013/ADR-017/ADR-018
- 关联Issue：[#6](https://github.com/851432669/Vehicle-IoT-Platform/issues/6)

## 背景与目标
G-BOS模拟业务缺少面向车辆的聚合视图。本任务将已存在的车辆、终端、业务人员、最新定位、待确认报警和待处理机务按车辆聚合为只读总览抽屉，车辆管理与监控中心两个入口复用同一组件。数据继续来自当前租户模拟快照，明确标注模拟。

## 实施内容
- 新增 `Web/G-BOS/frontend/src/application/gbos/vehicle-overview.ts` 纯选择器：按车辆ID精确关联档案/终端（terminalId正向+terminal.vehicleId反向回退）/业务人员（personId）/最新定位（按time取最大）/待确认报警与待处理机务（严格vehicleId过滤，时间倒序）；数据缺失返回null或空集，不补造数据；filter/sort不改动快照源数组。
- 新增 `presentation/gbos/vehicle/VehicleOverviewDrawer.vue` 抽屉：右侧滑出、覆盖层点击关闭、ESC关闭并恢复打开前焦点、打开时聚焦面板；分区展示档案/终端/人员/定位/报警/机务；缺失关联显示"暂无…记录"，缺失标量显示"—"；页眉与脚注均标注模拟数据、只读、不发起业务写请求；390px以下单列布局，长编号overflow-wrap防溢出。
- `FleetConsole.vue` 有限接线：车辆管理行"详情"在vehicles页改开抽屉（其余页面维持原记录弹窗）；监控detail-panel增加"查看车辆详情"按钮（canRead且有选中车辆时）；页面切换时关闭抽屉。地图选择行为、公开VehicleDetail、其余页面逻辑未改动。
- 新增 `tests/vehicle-overview.test.ts` 共8项选择器测试。

## 验收核对
1. 两入口同一组件：车辆管理行详情与监控中心按钮均打开VehicleOverviewDrawer，state为单一overviewVehicleId；页面切换/关闭清空，不残留上一车辆；快照刷新时computed即时重算，车辆被删显示未找到，账号切换/登出时store.reset()后data为null，抽屉不展示旧租户数据。
2. 权限：入口仅在canRead（gbos:simulation:read，含*:*:*）时出现；抽屉只读store数据、无apiRequest调用；人员卡片注明"模拟档案，不是登录账号"。
3. ESC关闭、焦点返回、面板聚焦已实现；390px单列布局与溢出防护已实现（代码级）。
4. 选择器测试覆盖：关联守恒（每条待确认/待处理记录恰属一个车辆总览）、异车记录不混入、终端正向/反向关联、人员关联、最新定位选取、缺失/空数据、null/未知车辆、快照切换与源数组不被改动。

## 验证结果
| 检查/命令 | 实际结果 | 未验证范围或原因 |
| --- | --- | --- |
| npm ci（A工作区独立安装） | 成功（复用本机缓存；esbuild allow-scripts警告为策略提示，不影响构建） | — |
| npm run typecheck（vue-tsc --noEmit） | 通过，0错误 | — |
| npm test（vitest run） | 7个文件：28项通过、1项跳过（auth-live既有在线用例）；含新增vehicle-overview 8项 | 在线登录用例沿用既有跳过配置 |
| npm run build:prod | 成功（FleetConsole 202.96 kB等产物生成） | — |
| 浏览器UI检查（两入口点击、ESC/焦点实测、390px视觉） | 未验证 | 本工作区未启动5174前端与8081后端；建议集成环境复核 |
| 真实只读/无权限账号实测 | 未验证 | 需运行中的G-BOS后端与测试账号 |

## 改动文件
| 文件 | 目的 |
| --- | --- |
| Web/G-BOS/frontend/src/application/gbos/vehicle-overview.ts | 新增纯选择器 |
| Web/G-BOS/frontend/src/presentation/gbos/vehicle/VehicleOverviewDrawer.vue | 新增可复用详情抽屉 |
| Web/G-BOS/frontend/src/presentation/gbos/FleetConsole.vue | 两入口接线与状态清理 |
| Web/G-BOS/frontend/tests/vehicle-overview.test.ts | 新增选择器测试 |
| tasks/completed/TASK-036.md | 本任务记录 |

## 范围遵守
未新增后端API/数据库表；未修改鉴权协议、公开VehicleDetail、5173总台；未触发n8n或报告发送；未修改VERSION、CHANGELOG、docs/releases及共享进度文件。

## 阻塞与交接
无阻塞。浏览器级UI与真实权限账号验证待集成环境复核；后续轮次可在本组件上叠加报警确认联动（第二轮A方向"报警与车辆详情联动"）。

## Codex集成审查补充（2026-10-24 / TASK-038）

原head b601937的3项新增回归用例均失败：账号/租户切换不主动清空快照、读取权限撤回仍保留快照、撤回期间迟到响应可回填。现已在simulation store同步失效数据与请求世代，读取前和响应落地前校验权限；抽屉撤回/切换关闭。补充Tab/Shift+Tab焦点约束、滚动锁定与ESC/卸载清理，避免模态框焦点落入背景。

集成候选验证：G-BOS 31项单元测试通过；既有auth-live 1项跳过（依赖本地后端及会写入测试档案，未启用）。类型检查0错误、生产构建通过。Chrome fixture检查覆盖车辆/监控两入口、只读/无权限、账号/租户切换、权限撤回、ESC恢复焦点、双向Tab和390px抽屉，交互无业务写请求。浏览器使用合成身份/业务快照，不能作为真实后端多租户授权审计。后续以协调者TASK-038合并后结果为准。

新增改动：application/gbos/simulation.ts、tests/simulation-scope.test.ts；既有simulation.test.ts补齐读取权限fixture。未更改服务端API/数据库/会话协议。

## 合并后回执

PR #8已合dev，dev-r0003；与PR #9集成后的实际e7921af复验：G-BOS31项单测/类型/构建通过，既有auth-live跳过；全仓56项浏览器检查通过。原记录中的浏览器未验证由TASK-038的fixture验收补充，真实后端账号/授权仍未验证。完整[审查结果](../../docs/reviews/TASK-038.md)。
