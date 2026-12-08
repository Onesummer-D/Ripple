import './graph-evidence-diagnostics.css'

export type GraphDiagnosticClassification = 'source-proven' | 'runtime-observed' | 'semantic-candidate' | 'unknown' | 'not-proven' | 'evidence-unavailable'
export type GraphDiagnosticKind = 'source-use' | 'consumer-pair'
export type GraphDiagnosticEvidenceState = 'complete' | 'partial' | 'missing' | 'invalid'
export type GraphProjectionTrust = 'trusted' | 'untrusted'

export interface GraphEvidenceDiagnosticBinding {
  id: string
  ac: 'AC6.2' | 'AC6.4'
  kind: 'source-use' | 'consumer-pair'
}

/** Runtime brand for the internal C-to-F adapter path; ordinary records lack it. */
export const GRAPH_EVIDENCE_ADAPTER_BRAND = Symbol('ripple.graph-evidence.adapter')

export interface GraphEvidenceProjection {
  trust: GraphProjectionTrust
  projectionId: string
  kind: 'fixture-projection' | 'sourcegraph-projection'
}

export interface GraphEvidenceSource {
  path?: string
  charOffset?: number
  byteOffset?: number
  relationId?: string
  sourceAnchorRelationId?: string
  sourceRef?: string
  evidenceRefs?: string[]
}

export interface GraphEvidenceRecord {
  /** UI display id; it is not the upstream row identity. */
  id: string
  displayId: string
  rawRowId?: string
  projectionId?: string
  projection?: GraphEvidenceProjection
  ac: 'AC6.2' | 'AC6.4'
  kind: GraphDiagnosticKind
  from: string
  to: string
  classification: GraphDiagnosticClassification
  evidenceState: GraphDiagnosticEvidenceState
  diagnosticBinding?: GraphEvidenceDiagnosticBinding
  reason?: string
  source?: GraphEvidenceSource
}

export const graphEvidenceDiagnosticFixture: readonly GraphEvidenceRecord[] = [
  {
    id: 'fixture-ac62-source-use-proven', displayId: 'fixture-ac62-source-use-proven', rawRowId: 'b-row-001', projectionId: 'fixture-projection-rel-ac62-home-hero-title',
    projection: { trust: 'trusted', projectionId: 'fixture-projection-rel-ac62-home-hero-title', kind: 'fixture-projection' },
    ac: 'AC6.2', kind: 'source-use', from: 'campaign.hero.title', to: 'HomeHero',
    classification: 'source-proven', evidenceState: 'complete',
    source: { path: 'src/content/campaign.ts', charOffset: 418, byteOffset: 472, relationId: 'rel-ac62-home-hero-title', evidenceRefs: ['E-SOURCE-USE-001', 'E-CONSUMER-001'] },
  },
  {
    id: 'fixture-ac62-source-use-candidate', displayId: 'fixture-ac62-source-use-candidate', rawRowId: 'b-row-002', projectionId: 'fixture-projection-rel-ac62-seasonal-candidate',
    projection: { trust: 'untrusted', projectionId: 'fixture-projection-rel-ac62-seasonal-candidate', kind: 'fixture-projection' },
    ac: 'AC6.2', kind: 'source-use', from: 'campaign.hero.title', to: 'SeasonalBanner',
    classification: 'semantic-candidate', evidenceState: 'partial', reason: '存在相似语义引用，但缺少严格 source-use 锚点。',
    source: { path: 'src/content/campaign.ts', charOffset: 418, byteOffset: 472, relationId: 'rel-ac62-seasonal-candidate', evidenceRefs: ['E-SEMANTIC-CANDIDATE-001'] },
  },
  {
    id: 'fixture-ac62-source-use-unproven', displayId: 'fixture-ac62-source-use-unproven', rawRowId: 'b-row-003',
    ac: 'AC6.2', kind: 'source-use', from: 'campaign.hero.title', to: 'PromoCard',
    classification: 'not-proven', evidenceState: 'missing', reason: '未取得可核对的 source-use 关系，不能证明该消费者。',
  },
  {
    id: 'fixture-ac64-consumer-pair-unknown', displayId: 'fixture-ac64-consumer-pair-unknown', rawRowId: 'b-row-004',
    ac: 'AC6.4', kind: 'consumer-pair', from: 'campaign.hero.title', to: 'ContactHeader',
    classification: 'unknown', evidenceState: 'missing', reason: 'consumer pair 的页面身份未完成配对，保守保持 UNKNOWN。',
    source: { path: 'src/pages/contact.tsx', charOffset: 92, byteOffset: 111, relationId: 'rel-ac64-contact-pair', evidenceRefs: [] },
  },
  {
    id: 'fixture-ac64-consumer-pair-partial', displayId: 'fixture-ac64-consumer-pair-partial', rawRowId: 'b-row-005',
    ac: 'AC6.4', kind: 'consumer-pair', from: 'campaign.hero.title', to: 'ProductsHeader',
    classification: 'not-proven', evidenceState: 'partial', reason: '只有一端有证据；跨端关系不满足 consumer pair 完整性。',
    source: { path: 'src/pages/products.tsx', charOffset: 136, byteOffset: 164, relationId: 'rel-ac64-products-pair', evidenceRefs: ['E-PAIR-LEFT-001'] },
  },
  {
    id: 'fixture-runtime-observed', displayId: 'fixture-runtime-observed', rawRowId: 'b-row-006', projectionId: 'fixture-runtime-observation',
    projection: { trust: 'trusted', projectionId: 'fixture-runtime-observation', kind: 'fixture-projection' },
    ac: 'AC6.4', kind: 'consumer-pair', from: 'campaign.hero.title', to: 'ProductsHero',
    classification: 'runtime-observed', evidenceState: 'complete', reason: '仅表示开发 Fixture 中观察到运行时消费，不等同于来源证明。',
    source: { relationId: 'rel-runtime-products-hero', evidenceRefs: ['E-RUNTIME-OBSERVED-001'] },
  },
  {
    id: 'fixture-evidence-unavailable', displayId: 'fixture-evidence-unavailable', rawRowId: 'b-row-007',
    ac: 'AC6.2', kind: 'source-use', from: 'campaign.hero.title', to: 'ArchiveCard',
    classification: 'evidence-unavailable', evidenceState: 'missing', reason: '证据服务未提供可核对数据；保持保守状态。',
  },
]

const classificationLabel: Record<GraphDiagnosticClassification, string> = {
  'source-proven': 'SOURCE-PROVEN',
  'runtime-observed': 'RUNTIME-OBSERVED',
  'semantic-candidate': 'SEMANTIC-CANDIDATE',
  unknown: 'UNKNOWN',
  'not-proven': 'NOT PROVEN',
  'evidence-unavailable': 'EVIDENCE UNAVAILABLE',
}
const evidenceLabel: Record<GraphDiagnosticEvidenceState, string> = {
  complete: '证据完整', partial: '证据部分存在', missing: '缺少证据', invalid: '数据无效',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeRecord(value: unknown, index: number, internalPath: boolean): GraphEvidenceRecord {
  if (!isRecord(value) || typeof value.id !== 'string' || (value.ac !== 'AC6.2' && value.ac !== 'AC6.4') ||
      (value.kind !== 'source-use' && value.kind !== 'consumer-pair') || typeof value.from !== 'string' || typeof value.to !== 'string') {
    return { id: `invalid-${index}`, displayId: `invalid-${index}`, ac: 'AC6.2', kind: 'source-use', from: '未知关系', to: '未知消费者', classification: 'not-proven', evidenceState: 'invalid', reason: '诊断记录结构无效，已按未证明处理。' }
  }
  const classification = value.classification === 'source-proven' || value.classification === 'runtime-observed' || value.classification === 'semantic-candidate' || value.classification === 'unknown' || value.classification === 'not-proven' || value.classification === 'evidence-unavailable' ? value.classification : 'not-proven'
  const evidenceState = value.evidenceState === 'complete' || value.evidenceState === 'partial' || value.evidenceState === 'missing' || value.evidenceState === 'invalid' ? value.evidenceState : 'invalid'
  const sourceValue = isRecord(value.source) ? value.source : undefined
  const source: GraphEvidenceSource | undefined = sourceValue ? {
    path: typeof sourceValue.path === 'string' ? sourceValue.path : undefined,
    charOffset: typeof sourceValue.charOffset === 'number' && Number.isSafeInteger(sourceValue.charOffset) ? sourceValue.charOffset : undefined,
    byteOffset: typeof sourceValue.byteOffset === 'number' && Number.isSafeInteger(sourceValue.byteOffset) ? sourceValue.byteOffset : undefined,
    relationId: typeof sourceValue.relationId === 'string' ? sourceValue.relationId : undefined,
    sourceAnchorRelationId: typeof sourceValue.sourceAnchorRelationId === 'string' ? sourceValue.sourceAnchorRelationId : undefined,
    sourceRef: typeof sourceValue.sourceRef === 'string' ? sourceValue.sourceRef : undefined,
    evidenceRefs: Array.isArray(sourceValue.evidenceRefs) && sourceValue.evidenceRefs.every(item => typeof item === 'string') ? sourceValue.evidenceRefs as string[] : undefined,
  } : undefined
  const projection = isRecord(value.projection) && (value.projection.trust === 'trusted' || value.projection.trust === 'untrusted') && typeof value.projection.projectionId === 'string' && (value.projection.kind === 'fixture-projection' || value.projection.kind === 'sourcegraph-projection')
    ? { trust: value.projection.trust, projectionId: value.projection.projectionId, kind: value.projection.kind } as GraphEvidenceProjection : undefined
  const adapterPath = value && typeof value === 'object' && GRAPH_EVIDENCE_ADAPTER_BRAND in value && (value as Record<PropertyKey, unknown>)[GRAPH_EVIDENCE_ADAPTER_BRAND] === true
  const proven = classification === 'source-proven' && evidenceState === 'complete' && (internalPath || adapterPath) && (adapterPath || projection?.trust === 'trusted') && Boolean(value.projectionId && source?.path && source.charOffset !== undefined && source.byteOffset !== undefined && source.relationId && source.evidenceRefs?.length)
  return { id: value.id, displayId: typeof value.displayId === 'string' ? value.displayId : value.id, rawRowId: typeof value.rawRowId === 'string' ? value.rawRowId : undefined, projectionId: typeof value.projectionId === 'string' ? value.projectionId : projection?.projectionId, projection, ac: value.ac, kind: value.kind, from: value.from, to: value.to, classification: proven ? classification : classification === 'source-proven' ? 'not-proven' : classification, evidenceState: proven ? evidenceState : classification === 'source-proven' && !proven ? 'invalid' : evidenceState, reason: typeof value.reason === 'string' ? value.reason : classification === 'source-proven' && !proven ? '缺少受信投影或完整来源锚点，不能标记为已证明。' : undefined, source }
}

export function GraphEvidenceDiagnostics({ records = graphEvidenceDiagnosticFixture, fixtureName = 'M3-P1 开发 Fixture · 只读诊断' }: { records?: readonly unknown[]; fixtureName?: string }) {
  const builtInFixture = records === graphEvidenceDiagnosticFixture
  const normalized = records.map((value, index) => normalizeRecord(value, index, builtInFixture))
  return <section className="graph-evidence-diagnostics" data-testid="graph-evidence-diagnostics" aria-labelledby="graph-evidence-diagnostics-title">
    <header className="graph-evidence-diagnostics-header"><div><span className="eyebrow">GRAPH EVIDENCE / READ ONLY</span><h2 id="graph-evidence-diagnostics-title">关系证据诊断</h2><p>逐条查看来源、证据等级和未证明原因。</p></div><span className="graph-evidence-fixture-badge">{fixtureName}</span></header>
    <p className="graph-evidence-boundary" role="note">开发 Fixture 仅用于界面预研，不构成 B v5、SourceGraph、授权或 Verification 证明；本面板没有编辑、升级证据或 Apply 操作。</p>
    <div className="graph-evidence-list">{normalized.map(record => <article className={`graph-evidence-card certainty-${record.classification}`} key={record.id} data-testid={`graph-evidence-${record.id}`}>
      <div className="graph-evidence-card-top"><span className="graph-evidence-ac">{record.ac} · {record.kind === 'source-use' ? 'source-use' : 'consumer pair'}</span><span className={`graph-evidence-status status-${record.classification}`} data-testid={`graph-evidence-status-${record.id}`}>{classificationLabel[record.classification]}</span></div>
      <h3>{record.from} <span aria-hidden="true">→</span> {record.to}</h3>
      <p className="graph-evidence-state">{evidenceLabel[record.evidenceState]}{record.reason ? ` · ${record.reason}` : ''}</p>
      <dl className="graph-evidence-meta">
        <div><dt>B 原始 row ID</dt><dd><code>{record.rawRowId ?? '未提供'}</code></dd></div>
        <div><dt>投影稳定 ID</dt><dd><code>{record.projectionId ?? '未提供'}</code></dd></div>
        <div><dt>UI 显示 ID</dt><dd><code>{record.displayId}</code></dd></div>
        <div><dt>关系 ID</dt><dd><code>{record.source?.relationId ?? '未提供'}</code></dd></div>
        <div><dt>来源路径</dt><dd><code>{record.source?.path ?? '未提供'}</code></dd></div>
        <div><dt>字符 offset</dt><dd><code>{record.source?.charOffset ?? '未提供'}</code></dd></div>
        <div><dt>字节 offset</dt><dd><code>{record.source?.byteOffset ?? '未提供'}</code></dd></div>
        <div><dt>sourceRef</dt><dd><code>{record.source?.sourceRef ?? '未提供'}</code></dd></div>
        <div><dt>source anchor relation</dt><dd><code>{record.source?.sourceAnchorRelationId ?? '未提供'}</code></dd></div>
      </dl>
      <details><summary>证据引用（{record.source?.evidenceRefs?.length ?? 0}）</summary>{record.source?.evidenceRefs?.length ? <ul>{record.source.evidenceRefs.map(ref => <li key={ref}><code>{ref}</code></li>)}</ul> : <p>没有可核对的证据引用。</p>}</details>
    </article>)}</div>
  </section>
}
