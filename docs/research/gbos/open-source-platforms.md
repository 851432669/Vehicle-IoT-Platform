# 公开开源车联网/IoT平台比较

核对日期：2026-10-14（Asia/Shanghai）。只读网络检索，没有下载/部署或替换现有底座。

## G-BOS查找结论
检索G-BOS/海格相关官方页面、GitHub名称/说明、Gitee搜索结果，未找到可确认属于海格G-BOS的官方开源仓库及开源许可证。仅表示本次没有验证到，不能证明世界上不存在任何源码；同名低Star仓库不作为官方版本推荐。

[海格官方介绍](https://www.higer.com/mobile/transportation/4004.html)把G-BOS作为安全/运营/维保智慧平台；[海格功能介绍](https://es.higer.com/Spain/Technology/index.aspx)列出GPS、驾驶/能耗、维修及远程故障等能力。公开资料支持功能研究，不等于提供开源代码或授权复用商标。

## Star与维护快照
以下数字来自查询当时GitHub官方API的stargazers_count；全部archived=false，最近推送均在2026-10-13 UTC。推送时间/Star只说明仓库活动与关注度，不证明功能完整、服务稳定或已满足租户隔离。

| 仓库 | Star | 官方API SPDX标记 | 已读许可/范围 | 适合参考的部分 |
| --- | ---: | --- | --- | --- |
| [Traccar](https://github.com/traccar/traccar) | 7,869 | Apache-2.0 | Apache-2.0 | Java GPS车辆定位、轨迹、围栏、告警与报表；不是完整新能源控制器分析平台 |
| [JetLinks社区版](https://github.com/jetlinks/jetlinks-community) | 6,655 | Apache-2.0 | Apache-2.0；企业版能力另核对 | Java/Spring设备接入、物模型、遥测/时序、规则告警；是通用IoT，车辆/VCU/BMS业务需设计 |
| [Fleetbase](https://github.com/fleetbase/fleetbase) | 4,327 | AGPL-3.0 | AGPL与商业双许可 | 车队/运输调度、物流订单、实时追踪；重点是运营，不能等同新能源遥测平台 |
| [OpenRemote Core](https://github.com/openremote/core) | 1,920 | NOASSERTION | [源码LICENSE](https://github.com/openremote/core/blob/main/LICENSE.txt)写明AGPLv3或以后 | 资产/设备、规则、仪表盘、realms多租户；有独立车队扩展 |
| [ThingsBoard](https://github.com/thingsboard/thingsboard) | 22,546 | NOASSERTION | 4.4起BUSL1.1，旧版本另核对 | 遥测/设备/仪表盘/规则成熟；当前不是可以直接按旧Apache条款使用的版本 |

Star来源分别为官方API：api.github.com/repos/traccar/traccar、jetlinks/jetlinks-community、fleetbase/fleetbase、openremote/core、thingsboard/thingsboard；功能与许可依据对应主仓库README/LICENSE。GitHubAPI的NOASSERTION不是无许可，也不是可随意商用，需要读实际许可。

[OpenRemote车队扩展](https://github.com/openremote/fleet-management)本身只有51 Star，不能把Core的1,920算到该扩展；扩展README说明定位/会话及Teltonika数据识别，但并非G-BOS官方源码。

## ThingsBoard版本区别（影响现有自有品牌目标）
[当前README](https://github.com/thingsboard/thingsboard)声明4.4开始使用BUSL1.1；[当前LICENSE](https://github.com/thingsboard/thingsboard/blob/master/LICENSE)的免费生产使用有设备数量/商业用途/单服务器/品牌展示与许可key条件，不应描述为“所有版本Apache2.0、可免费移除品牌做任意商用SaaS”。
[v4.3.1许可](https://github.com/thingsboard/thingsboard/blob/v4.3.1/LICENSE)仍为Apache2.0，说明版本差异；本次未评估其安全维护/兼容性，不因旧许可就直接推荐部署旧版本。

[Fleetbase许可说明](https://github.com/fleetbase/fleetbase#license)有AGPL网络提供修改版本的源码义务和商业授权选项；OpenRemote也要按实际AGPL条款核对自有产品的接入方式。不作“所有自有代码必然需要开源”或“都能直接闭源”推断，落地应核对版本/依赖/授权范围。

## 针对本项目的候选取舍
本轮初步比较后，用户明确指定学习Traccar定位/轨迹/围栏/驾驶行为/告警/报表、ThingsBoard遥测/仪表盘/规则/告警和Fleetbase实时追踪，并确认自有G-BOS业务网页从属于总台（ADR-010）。当前学习分工以 [自有平台规划](platform-plan.md)为准；JetLinks仅保留为备选。参考设计与采用源码/安装部署分别评估。

以下保留首轮功能匹配判断作为研究记录，不是当前已确认技术采用方案：
1. 车辆位置/轨迹/围栏/行驶类报表优先阅读Traccar；其Java后端和REST接口可作为模块接入候选，设备协议仍需真实样本验证。
2. 控制器/电池等遥测、设备物模型、规则告警优先阅读JetLinks社区版；它使用响应式栈，不能直接假设把代码复制到现有MVC就能运行。
3. 运输调度/订单/运营流程参考Fleetbase；无需为界面功能研究直接更换当前Java/Vue底座。
4. OpenRemote可参考资产/规则/租户概念；ThingsBoard可研究设计但需按版本及实际生产用途核对许可。

目前保留已确认RuoYi基础身份/权限，G-BOS按只读规则研究业务流程；按实际车辆协议/字段评估Traccar/JetLinks的能力缺口，再定义自己的车联网模块。没有一个本次候选被验证为“G-BOS整套直接替代品”，AI和日/周/月报转发仍需本项目单独设计与验证。

本次验证是官方页面/README/许可/API元数据核对，候选安装、源码构建、设备接入、SaaS隔离、协议覆盖、AI/报告均未验证。TASK-012的Chrome/网页API调研仍未完成。
