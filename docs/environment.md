# 本地开发环境核查

最后核查：2026-10-13（Asia/Shanghai）

## 核查结论
IDEA 与 JDK 21 已安装。2026-10-13 用户授权修改全局设置后，系统及当前用户 JAVA_HOME 已设置为 D:\jdks\ms-21.0.12.1，系统 PATH 首位为该目录的 bin；原有 Java 8 路径保留。根据持久设置构建的新进程验证 java/javac 均为 21.0.12.1。已打开的应用需重启才能继承新环境。

本机环境与项目构建状态分别记录：已按确认的 RuoYi 底座初始化前后端，后端编译基线设为 Java 21，具体依赖来自固定源码。IDEA 项目 SDK 与应用启动仍未验证。

## 实际检测结果
| 工具/配置 | 实际结果 | 验证边界 |
| --- | --- | --- |
| IntelliJ IDEA | 2026.2.3，build 262.10968.63；已运行 | 产品信息、安装记录、运行进程均已核对 |
| IDEA 安装位置 | D:\JetBrains\IntelliJ IDEA 2026.2.3 | 未修改 IDE 设置 |
| JDK 21 | Microsoft OpenJDK 21.0.12.1，x86_64 | java、javac、--release 21 编译和运行均通过 |
| JDK 21 安装位置 | D:\jdks\ms-21.0.12.1 | 路径存在，release 与实际命令版本一致 |
| IDEA SDK 登记 | ms-21，指向上述 JDK | 核对 jdk.table.xml；项目 SDK 未验证 |
| 默认 java | 新进程命中 JDK 21.0.12.1 | 原环境是 Java 8；旧进程需重启 |
| JAVA_HOME | 用户与系统均指向 D:\jdks\ms-21.0.12.1 | 已按用户明确授权写入并核对持久值 |
| 默认 javac | 新进程命中 JDK 21.0.12.1 | 系统 PATH 首位已设置 JDK bin |
| Maven | IDEA 自带 Apache Maven 3.9.16 | 临时指定 JAVA_HOME 后 mvn.cmd -version 使用 JDK 21 成功 |
| 全局 mvn / gradle | 当前 PATH 未找到 | 不代表所有磁盘位置均不存在；项目无 Wrapper |
| Node.js / npm | v24.18.1 / 11.16.0 | 前端生产构建及 Vite 开发启动已验证 |
| MySQL | 客户端 8.0.46，MySQL80 服务 Running | 未登录数据库，服务端版本、账号权限与项目数据库未验证 |
| Docker | CLI 与引擎报告 29.7.2 | docker info 成功；未启动项目容器 |
| Redis | 独立 Docker 7.4.11，127.0.0.1:16379 | 启用密码，PING/实际验证码/缓存/登录验证通过；无需添加全局 redis-server |
| GitHub | 851432669/Vehicle-IoT-Platform 为私有空仓库 | gh repo view 已重新核对；本地文档未发布 |

IDEA 自带 Maven 入口：
`D:\JetBrains\IntelliJ IDEA 2026.2.3\plugins\maven-plugin\lib\maven3\bin\mvn.cmd`。

## 已执行检查
- Get-Command java/javac/mvn/gradle/node/npm/git/gh；用户及系统 JAVA_HOME、PATH 定位。
- IDEA 产品信息、安装记录与运行进程路径；仅读取 SDK 名称、版本与路径。
- JDK 21 绝对路径 java -version、javac -version。
- 在独立临时目录执行 javac --release 21 和 java 运行最小程序，输出 JDK21_COMPILE_RUN_OK；临时文件已清理。
- IDEA 内置 mvn.cmd -version，仅在本次命令进程设置 JAVA_HOME，随后恢复原值。
- node --version、npm.cmd --version、mysql --version、Docker CLI/引擎版本及 MySQL 服务状态。
- git status、git remote -v、gh repo view；本地 main 无提交，远程仓库为空。

## 待处理与未验证
1. 全局 Java 配置已完成，重启 IDEA/Codex/终端后生效；旧进程内仍可能保留 Java 8 PATH，不据此覆盖已验证的持久设置。Java 8 未卸载。
2. 在 IDEA 导入 Web/backend/pom.xml 后核实 Project SDK、Maven 导入和运行 JDK 均为 21，不能把 IDE 自身运行时当成项目 SDK。
3. 构建使用 IDEA 内置 Maven 3.9.16 或另行安装的兼容 Maven；目前未将 IDE 内置 Maven 添加为全局命令。应用、数据库和租户验证另行记录。
4. TASK-005已准备独立Docker MySQL8.4.11（13306）/Redis7.4.11（16379）及私有配置；TASK-008补足中文导入和IDEA排除/入口，36项真实基础API通过。旧MySQL80数据未改；运行与未验证范围见 [本地平台](local-platform.md)。本机16GB内存，IDEA启动索引阶段观察空闲低于1GB；IDE堆仍2GB，应用堆限制768MB，不停止用户其他应用。
5. 本地沙箱进程启动失败，操作使用经过自动审批的沙箱外命令；系统设置修改依据用户在本次会话的明确授权，经 Windows UAC 提升后完成。

## 全局设置修改记录
- 修改前：用户和系统 JAVA_HOME 均为空，系统 PATH 首项为 Oracle Java 8 路径。
- 修改后：用户和系统 JAVA_HOME 均为 D:\jdks\ms-21.0.12.1；系统 PATH 前置 JDK 21 bin，其余原条目保持原顺序，用户 PATH 未改。
- 备份：.local/java-environment-backup-20261013.json，已被 .gitignore 排除；包含原始四项环境设置。
- 执行结果：.local/java-environment-result-20261013.json，Status=success。
- 执行脚本：scripts/configure-java21.ps1；需管理员权限且备份匹配，写入前检查 JDK 路径。
- 验证：从持久机器/用户设置重建环境后启动新 PowerShell，java -version 与 javac -version 均返回 21.0.12.1。
- 恢复方式：如需恢复，按备份中原值分别还原机器 JAVA_HOME/PATH 与用户 JAVA_HOME；不要还原或覆盖之后发生的无关环境变化。本次未执行恢复。

项目需求与当前状态分别见 [需求说明](requirements.md)、[开发进度](progress.md) 和 [当前任务](../tasks/current.md)。
