# G-BOS 2.0 1.0.0发布索引

2026-10-30用户已批准发布当前模拟数据版本。完整说明、验证及未完成项见[产品发布说明](../../Web/G-BOS%202.0/docs/releases/1.0.0.md)。

产品独立版本为1.0.0，标签gbos2-v1.0.0；仓库根VERSION0.1.0不变，不把其他产品同步提升为1.0.0。正式标签绑定dev→master PR的merge commit，实际SHA置于标签附注/Release中，避免在提交内自引用。

PR #18业务增量已进入PR #17，随后整体squash合dev/a131c5b，对应dev-r0008。发布维护为TASK-044，不改应用代码。已确认的验证仍有效，未重新假称执行生产/实车或全角色矩阵检查。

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
