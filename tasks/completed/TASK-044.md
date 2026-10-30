# TASK-044：G-BOS 2.0 1.0.0发布

日期2026-10-30。用户指令：先发布吧。执行：Codex协调者。状态：已完成。

范围：审查确认最新head及本地验证；PR #18进入审查分支、PR #17合dev；集成编号；独立产品发布说明和源码/构建包；dev→master merge commit；gbos2-v1.0.0附注标签与GitHub Release。

不修改应用源码；根平台VERSION保持0.1.0；不改变A/B任务。56后端/101 HTTP/58页及IAM证据沿用经树哈希核对一致的版本，未声称生产或实车验收。整体TASK-043的剩余业务仍进行中。

验收：主分支仅经PR更新、发布标签指向实际master合并、资产无私有凭据且校验值可用、最终说明含未完成项。关联发布说明docs/releases/gbos2-v1.0.0.md。

## 2026-10-30正式发布回执

- 已发布：[G-BOS 2.0 1.0.0](https://github.com/851432669/Vehicle-IoT-Platform/releases/tag/gbos2-v1.0.0)，时间2026-10-30 13:15:32（Asia/Shanghai），非草稿。
- 发布PR：[PR #20](https://github.com/851432669/Vehicle-IoT-Platform/pull/20)，dev→master采用merge commit，正式SHA `22ebf398d6a4c475e7866b4e059c10840a26c7ff`。
- 独立附注标签gbos2-v1.0.0绑定上述master提交；root VERSION0.1.0及旧v0.1.0未改。
- 三份下载文件均已核对GitHub服务器与本地SHA256/大小相同：

| 文件 | 大小 | SHA256 |
|---|---:|---|
| gbos2-backend-1.0.0.jar | 163703658字节 | 08ab36b7d724968b023f1368839cfee0006f848700ca3cac5ca4ef94a33ac6c1 |
| gbos2-frontend-3008-1.0.0.tar.gz | 2320870字节 | 83068d8ec2969e06b00c2e34d549da5d6d9c4b4b1773d1def553f4b0acf6e36a |
| SHA256SUMS.txt | 189字节 | 71348d0c19d92214d5b9e872ff2532a408a877f124a768d4916b498c4e61c333 |

下载包版本及138个应用/前端条目已检查，无本机随机运行凭据命中，不含私有.env/Cookie/私钥。

源码与产品发行已完成，已有本机3008模拟环境保留；不是新的生产部署。TASK-043剩余功能、实车接入及生产验证仍未完成。

集成：dev-r0008/a131c5b业务、dev-r0009/a574a94发布准备；本回执合dev后以dev-r0010附注标识，不移动正式产品标签。
