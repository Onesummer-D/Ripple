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
| `b11-v5-final34d2.json` | `859d74b78613865d7757deff4f87e7c5fb3ac345d1046466fd8956e2753c853a` | AC6.2 detail、AC6.4 anchored/uncovered pair 数组、Graph 状态 | AC6.2 没有 123 条独立 row ID 清单；AC6.4 pair 对象没有 B 原始 row ID 字段 |
| `b11-ac64-four-pair-evidence.json` | `6ed373f5548187745d22cd71dd19fc06d1e5117ef9d7dbe03d9a626f1a80a548` | 四条 AC6.4 独立证据样本 | 仅四条样本，不能代表 147 条完整清单 |
| `b11-v5-comparison.json` | `dee8e9a09ba830cc463ee2bd1ace0d545dce8f2e70c604a75dccd2876cf5ac1f` | B v5 对比汇总与版本比较 | 汇总材料，不替代逐条原始证据 |

因此当前 D 矩阵对 AC6.2 的逐条 row 记录状态为 `evidence-unavailable`；AC6.4 可回溯 147 个 pair 对象的字段，但原始 row ID 身份为 `evidence-unavailable`。D 不把 token、文件、offset 或数组序号重新命名成原始 row ID。

## 只读边界

D 的分类合同只接受冻结 GraphDigestV2、B v5 原始 JSON 和明确来源的证据输入。展示投影可以复制字段并附加诊断原因，但不能改变输入 Graph、Relation certainty、unresolved、GraphDigest 或任何授权状态。

C 的纯函数实现和测试由 C 独立提交；D 本分支不新增 `src/core` 文件，不修改 `graph-identity-v2.ts`、`graph-identity-v2-adapter.ts`、`graph-producer-evidence-v1.ts`、`local-project-api.ts` 或 Runtime Identity 文件。

## 当前停点

D 首批交付为分类合同和证据清单，状态为 `evidence-only / evidence-unavailable for missing row-level AC6.2 identity`。B 需要补齐原始 AC6.2 row ID、逐条来源锚点和分类理由后，D 才能生成 123 条逐项矩阵。A/B 冻结口径前，不得把汇总数字展开成 PASS 记录。
