# M3 Evidence Diagnostics v1（D）

状态：`evidence-only / D contract and evidence inventory`

基线：`d066bf8044166faf0ca0b063ed1bdc9d2825e2aa`

本文件只定义 B v5 证据的分类口径和只读输入合同。它不实现 C 的 `sourcegraph-evidence-projection`，不修改 GraphDigestV2、SourceGraph、Runtime Identity 或授权链。

## 冻结计数

AC6.2 共 123 条 source-use：34 条严格覆盖，89 条未证明。89 条的冻结分类为：

| 分类 | 数量 |
| --- | ---: |
| `unsafe-old-association` | 51 |
| `valid-semantic-candidate` | 13 |
| `unsupported-unknown` | 25 |
| `implementation-regression` | 0 |

AC6.4 共 147 个 consumer pair：34 个严格锚定，113 个 `UNKNOWN`。

这些数字只作为 B v5 汇总口径。没有逐条原始 row ID 和完整来源字段的条目必须标记 `evidence-unavailable`，不能由数量反推记录。

## 分类合同

每一条 D 诊断记录必须保留或明确声明以下字段：

- 稳定 ID：优先使用 B 原始 row ID；原始证据没有 row ID 时写 `null`，并把 `identityStatus` 设为 `evidence-unavailable`；不能用数组序号冒充 row ID。
- `sampleIdentity`：固定工程、B v5 输入文件、项目 commit/tree、sourceDigest、side（如有）。
- 来源锚点：`sourceRef`、文件路径、char/code-unit offset、UTF-8 byteOffset、selectorScope、Relation ID 和 `sourceUse`（有证据才填写）。
- 证据引用：原始 JSON 路径、probe/matcher 版本、输入 SHA-256、运行 SHA 和工件路径。
- `originalStatus`：B 原始状态，例如 `STRICT`、`UNKNOWN`、`PENDING`；缺失时为 `evidence-unavailable`。
- `classification`：只能使用本文件声明的分类闭集。
- `classificationReason`：来自原始证据的理由；没有原文时写 `evidence-unavailable`。
- `displayStatus`：只读展示状态，不写回 Graph certainty。

AC6.2 的分类闭集为：`unsafe-old-association`、`valid-semantic-candidate`、`unsupported-unknown`、`implementation-regression`、`evidence-unavailable`。

AC6.4 在 B 当前材料没有冻结逐条分类闭集。没有 A/B 会签前，D 只允许保留 `strict-anchored`、`UNKNOWN` 和 `evidence-unavailable`，不得把 113 条 UNKNOWN 拆成新的原因类别。

## 证据状态映射

| 输入证据 | D 展示状态 | 允许的含义 |
| --- | --- | --- |
| Relation `certainty=source-proven` 且 sourceUse、端点、路径、offset 和证据引用完整 | `source-proven` | 保留原始严格来源结论，不提升范围 |
| Relation `certainty=runtime-observed` 且有运行实例和工件引用 | `runtime-observed` | 只展示运行时观测，不等于静态 source-proven |
| Relation `certainty=semantic-candidate` | `semantic-candidate` | 必须原样保留，不能升级为严格覆盖 |
| Relation `certainty=unknown` 或 B 原始状态 UNKNOWN | `unknown` | 原始未知继续未知 |
| 证据缺失、row ID 缺失、来源路径无法回溯或证据互相矛盾 | `not-proven` + `evidence-unavailable` | 诊断表达；不能写回 Graph certainty |

`not-proven` 和 `evidence-unavailable` 是 D 的展示字段，不属于现有 Graph certainty 枚举，不进入 GraphDigest、Candidate、Scope、Verification、Approval、Apply 或 Rollback。

## B 原始材料清单

当前可读取的 B 证据来自固定工程 B v5 归档：

| 文件 | SHA-256 | 可用内容 | 限制 |
| --- | --- | --- | --- |
| `b11-v5-final34d2.json` | LF SHA-256 `859d74b78613865d7757deff4f87e7c5fb3ac345d1046466fd8956e2753c853a`；Git blob `1bdc151924620997aa8fcf67372289b59b49665d` | AC6.2 `declarationSetCoverage[*].sourceUseCoverage[*]`、AC6.4 `anchoredConsumerPairs`/`uncoveredConsumerPairs`、Graph 状态 | AC6.2 和 AC6.4 都没有 B 原始 row ID；当前 CRLF checkout 字节 SHA-256 为 `a93cab1562417d3bda4c93aed8970c32440df1abd02dd2e275f27c76b1e9937e` |
| `b11-ac64-four-pair-evidence.json` | `6ed373f5548187745d22cd71dd19fc06d1e5117ef9d7dbe03d9a626f1a80a548` | 四条 AC6.4 独立证据样本 | 仅四条样本，不能代表 147 条完整清单 |
| `b11-v5-comparison.json` | `dee8e9a09ba830cc463ee2bd1ace0d545dce8f2e70c604a75dccd2876cf5ac1f` | B v5 对比汇总与版本比较 | 汇总材料，不替代逐条原始证据 |

## 逐项可读取明细

本轮在白名单 JSON 中直接嵌入只读明细，不新增第三个文件：

- AC6.2 从 `declarationSetCoverage[*].sourceUseCoverage[*]` 展开 123 条。每条原样保留 `token`、`file`、`offset`、`byteOffset`、`selector`、`covered`，并带有 `sourcePath` 和可复算的 `sourcePointer`。`rowId` 固定为 `null`，因为 B 没有原始行身份。
- AC6.4 以 `anchoredConsumerPairs` 的 147 个对象作为主序列，原样保留每个 pair 和 `anchored`；其中 34 条为 `true`、113 条为 `false`。`uncoveredConsumerPairs` 的 113 条只作为交叉来源指针保留，不能生成第二套身份。
- 每条明细的 `evidenceKind` 是 `coverage-detail` 或 `consumer-pair-detail`，`strictSourceProof` 固定为 `not-established`，`displayStatus` 固定为 `not-proven`。这表示可读取的覆盖/配对诊断数据，不表示 Graph 的严格来源证明。
- `51/13/25/0` 仍只存在于汇总分类，不按明细行分配；数组索引只出现在 `sourcePointer`，不承担 row ID 语义。

`machineValidation` 对源文件字节哈希、明细总数、covered/anchored 分布、必需字段、来源指针唯一性、`rowId=null` 和两组 AC6.4 交叉指针执行机器校验。当前结果为通过；这不改变 evidence-only 边界。

## 只读边界

D 的分类合同只接受冻结 GraphDigestV2、B v5 原始 JSON 和明确来源的证据输入。展示投影可以复制字段并附加诊断原因，但不能改变输入 Graph、Relation certainty、unresolved、GraphDigest 或任何授权状态。

C 的纯函数实现和测试由 C 独立提交；D 本分支不新增 `src/core` 文件，不修改 `graph-identity-v2.ts`、`graph-identity-v2-adapter.ts`、`graph-producer-evidence-v1.ts`、`local-project-api.ts` 或 Runtime Identity 文件。

## 当前停点

D 当前交付为分类合同、可读取的 123 条 AC6.2 覆盖明细和 147 条 AC6.4 pair 明细，状态为 `evidence-only`。逐条 `rowId`、独立严格来源证明回执和汇总分类到具体行的归属仍为 `evidence-unavailable`。A/B 冻结口径前，不得把覆盖明细或 `anchored=true` 展开成 Candidate、Scope、Verification、Approval、Apply 或 Rollback 的授权结论。
