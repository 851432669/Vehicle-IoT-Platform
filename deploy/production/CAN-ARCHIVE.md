# CAN 归档试点

## 车辆与北京日期目录

新增对象使用 `prod/telemetry-can/v2/<租户>/<组织>/<车辆名称>_<车辆ID>/YYYY-MM-DD/`。
原帧进入 `raw/<协议>/HHmm-<SHA256>.json.zst`，日期按接收分钟计算。子系统数据进入
`decoded/<子系统>/HHmm-<SHA256>.json.zst`，日期按采集分钟计算。日期和时分均为北京时间。
归档目录记录完整对象键，已有 v1 对象继续随原对象键读取。重试遇到内容相同的旧段时复用原对象。
SSD 的十分钟热数据保存在 MySQL 中。手工导出帧文件可采用同一套车辆、日期目录。

## 自动归档和历史迁移

原帧按车辆、协议和接收分钟压缩，接收分钟完整结束且其中所有帧已满 600 秒后开始归档。有历史积压时，优先处理各车最近到期的分钟。子系统快照按采集秒合并，最近一次写入不足 600 秒的快照继续留在本地。COS 回读验证通过后才清理对应热记录。分钟边界和待处理批次会增加等待时间。COS 暂时不可用时保留本地数据。

启用生产自动归档前应用 V020–V023，核对备份及 COS 权限，并先用同一时段对比原帧查询和各子系统历史查询。原帧清理事务保留设备重传指纹，设备按原事件键重传不会重新产生一份数据。

```dotenv
GBOS_CANARCHIVE_AUTOMATIC=true
GBOS_CANARCHIVE_PRUNEENABLED=true
GBOS_CANARCHIVE_REPLAYINDEXENABLED=true
GBOS_CANSECONDS_ENABLED=true
GBOS_CANSECONDS_ARCHIVEENABLED=true
GBOS_CANSECONDS_PRUNEENABLED=true
GBOS_CANSECONDS_RETAINSECONDS=600
GBOS_CANSECONDS_LEGACYBACKFILLENABLED=true
```

旧版解码迁移依赖 V022 的完整秒索引，并沿用仅清理已验证模拟旧明细的限定。迁移完成后关闭 `GBOS_CANSECONDS_LEGACYBACKFILLENABLED`，再保留其余自动归档设置。批量迁移期间监控积压、COS 错误和磁盘余量。MySQL 回收的表内空间可供后续写入复用。表文件、二进制日志及数据库备份需要各自的空间回收和保留策略。

## 子系统秒数据自动归档

V021 加入 `gb2_can_second` 和 `gb2_can_second_archive`。接收事务按租户、组织、车辆、通信协议解析规则指定的子系统和采集秒合并字段，以 zstd 压缩块保存一行。秒级合并启用后，新 CAN 和归一化遥测的子系统值进入新表，旧版明细继续可查。缺字段的帧只更新本帧提供的字段，同秒晚到报文按采集时间及事件键处理。

整车控制器、动力电池、驱动电机等沿用 `POST /gbos2/telemetry/signals/{system}/query` 和原有权限。归档目录保留每个分钟段的采集秒，跨本地与 COS 时以车辆和采集秒排序去重，按当前页读对应对象。晚到的数据在接收时读取同秒已归档快照并合并，后续归档会生成新修订。

归档后台只处理已超出保留时间的完整分钟段。COS 对象回读通过后，在同一数据库事务发布归档目录并清理该段。本地在归档失败时保留，配置的磁盘余量低于阈值时 CAN 接入返回 503，发送端可使用原事件键重试。

生产接入先应用 V021，并保留下面的 COS 连接配置。首轮验证时保持 `PRUNEENABLED=false`，对比原页面查询和磁盘占用，之后在已验证的环境启用清理。暂停归档和清理时可关闭对应两个开关，已归档历史仍依赖秒数据查询及 COS 连接。

```dotenv
GBOS_CANSECONDS_ENABLED=true
GBOS_CANSECONDS_ARCHIVEENABLED=true
GBOS_CANSECONDS_LEGACYINDEXENABLED=true
GBOS_CANSECONDS_PRUNEENABLED=false
GBOS_CANSECONDS_RETAINSECONDS=600
GBOS_CANSECONDS_DISKPATH=/app
GBOS_CANSECONDS_DISKRESERVEBYTES=4294967296
```

10 分钟窗口针对新的子系统秒数据。原始 CAN 报文及旧 `gb2_signal_fact` 尚沿用原有保留策略，binlog 和 InnoDB 已分配表空间另行核对。生产环境还未发布 V021 或开启秒级清理。

启用 `LEGACYINDEXENABLED` 前要应用 V022 并按现网范围回填 `gb2_signal_legacy_second`。旧页面先从该索引精确选页，再读取选中的秒数据，避免每次从全部明细重新计算总量。后端容器从服务器私有目录读取归档和设备配置。

本机主工程回归 76 项通过、1 项跳过。硅谷真实 COS 验收将 4 份字段更新合并成整车控制器、动力电池、驱动电机 3 条秒数据，达到清理边界后上传 3 个对象，隔离库热行降为 0，三个既有子系统的历史查询结果一致。

## 已验收范围

2026-11-26 在硅谷服务器启动资源受限的临时容器，从隔离内存库取 68 帧模拟数据。使用现有私有桶的受保护凭据验证 COS S3 接口，凭据未离开服务器。一个 zstd 对象占 1,126 字节，SHA-256 为 `a208f3165ab19161deab786d11c02b70ddfad5bc8631aa0a269f2c7072c298d2`。

实际对象键为 `prod/telemetry-can/v1/cWEtZmUxM2UxMmY/100/c2ltLWE/cHJvdG9jb2wtYQ/1795673700-a208f3165ab19161deab786d11c02b70ddfad5bc8631aa0a269f2c7072c298d2.json.zst`。已核对归档前、COS 回读、清除隔离库原帧后的三份结果。原始字节、CAN ID、时间、解码值和分页一致。模拟篡改对象后，清理被拦截。本地回归也覆盖租户和组织隔离。

## 网页和接口

协议版本中的「CAN 模拟收发」弹窗提供「查询归档」。选车辆、协议和北京日期后，直接在原表格展示 CAN ID、通道、接收时间、原始帧及解码值。后端只下载当前页需要的已归档分钟段及需要裁剪的边界段，解压在内存中完成。

- `POST /gbos2/telemetry/can-archive/query` 使用现有遥测读取权限。筛选字段为 `vehicleId`、`protocolId`、`from` 和 `to`。
- `POST /gbos2/telemetry/can-archive/export` 供超级管理员归档一个已结束的接收分钟。以 `vehicleId`、`protocolId`、`minute`（UTC 分钟起点）为请求字段。仅包含 `SIMULATION` 原帧和其已保存的解码快照。
- `POST /gbos2/telemetry/can-archive/prune-pilot` 使用同一个请求。打开试点清理配置后，该操作只接受事件键以 `can-archive-pilot-` 开头的完整归档段。事务内重新核对本地记录，再按事件键精确删除。清理归档试点原帧时，原有子系统历史报表明细仍在 `gb2_signal_fact`。

## 启用条件

部署前按现有迁移流程应用 `V020__can_archive.sql`。先发布网页和接口并开启查询、归档。后端凭据使用专用 CAM 账户，只授予 `prod/telemetry-can/*` 下对象的 PutObject 和 GetObject 权限。凭据写入现有服务器私有环境配置。

```dotenv
GBOS_CANARCHIVE_ENABLED=true
GBOS_CANARCHIVE_REGION=na-siliconvalley
GBOS_CANARCHIVE_BUCKET=<存储桶全名>
GBOS_CANARCHIVE_SECRETID=<归档账号 SecretId>
GBOS_CANARCHIVE_SECRETKEY=<归档账号 SecretKey>
GBOS_CANARCHIVE_PRUNEENABLED=false
```

在目标环境重新验证归档查询后，再启用该环境的试点清理配置。当前生产网页未切换，本次仅在隔离数据库执行了清理。生产全量定时归档、既有子系统历史回读以及正常车辆的历史重传幂等仍需单独验收。当前删除在 InnoDB 内释放可复用页，物理空间缩减取决于后续表空间方案。

## 历史数据迁移与重传校验

迁移顺序为部署 V023 和对应后端、接通专用 COS 凭据、建立可查询归档、对比查询结果，最后清理已验证的本地段。V023 应用前保持 `GBOS_CANARCHIVE_REPLAYINDEXENABLED=false`。部署确认后启用该开关，重传检查的本地指纹在 COS 短暂不可用时仍生效。

- 原帧沿用 `POST /gbos2/telemetry/can-archive/export` 生成并回读按接收分钟的对象。归档目录发布后，从网页的「查询归档」核对分页和解码值。
- 旧解码明细按车辆、协议子系统和采集秒合并。通过 `POST /gbos2/telemetry/can-archive/backfill-signals` 提交 `system`、`vehicleId`、UTC 分钟起点 `minute` 和 `prune=false`。整车控制器、动力电池等沿用原有页面查询。
- 只在对比成功后启用 `GBOS_CANARCHIVE_PRUNEENABLED` 和 `GBOS_CANSECONDS_PRUNEENABLED`。原帧使用 `POST /gbos2/telemetry/can-archive/prune-verified`，请求与 export 相同。解码明细重复调用 backfill-signals 并传 `prune=true`。仅处理超过保留期的完整分钟内的模拟数据。
- 清理原帧时，在同一个事务内写入事件指纹和分钟定位，再删除该批本地帧。相同事件键的重传保持幂等，内容冲突继续拒绝。已有的按车辆和事件键回查接口能定位到归档历史。
- COS 对象按内容摘要命名，重试可重复执行。发现对象损坏、该段记录变化或行数对不上时，回滚本地删除。晚到帧可以生成新的分钟对象版本。旧分钟版本的保留策略独立处理。
- 清理以数据库实测行数、网页历史结果与重传验收为准。InnoDB 删除行后先回收可复用页。物理空间单独在维护窗口回收，恢复点和可用磁盘空间需先核对。
