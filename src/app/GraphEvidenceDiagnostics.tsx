import './graph-evidence-diagnostics.css'

export type GraphDiagnosticClassification = 'source-proven' | 'semantic-candidate' | 'unknown' | 'not-proven'
export type GraphDiagnosticKind = 'source-use' | 'consumer-pair'
export type GraphDiagnosticEvidenceState = 'complete' | 'partial' | 'missing' | 'invalid'

export interface GraphEvidenceRecord {
  id: string
  ac: 'AC6.2' | 'AC6.4'
  kind: GraphDiagnosticKind
  from: string
  to: string
  classification: GraphDiagnosticClassification
  evidenceState: GraphDiagnosticEvidenceState
  reason?: string
  source?: { path: string; offset: number; relationId: string; evidenceRefs: string[] }
}

export const graphEvidenceDiagnosticFixture: readonly GraphEvidenceRecord[] = [
  {
    id: 'fixture-ac62-source-use-proven', ac: 'AC6.2', kind: 'source-use', from: 'campaign.hero.title', to: 'HomeHero',
    classification: 'source-proven', evidenceState: 'complete',
    source: { path: 'src/content/campaign.ts', offset: 418, relationId: 'rel-ac62-home-hero-title', evidenceRefs: ['E-SOURCE-USE-001', 'E-CONSUMER-001'] },
  },
  {
    id: 'fixture-ac62-source-use-candidate', ac: 'AC6.2', kind: 'source-use', from: 'campaign.hero.title', to: 'SeasonalBanner',
    classification: 'semantic-candidate', evidenceState: 'partial', reason: '存在相似语义引用，但缺少严格 source-use 锚点。',
    source: { path: 'src/content/campaign.ts', offset: 418, relationId: 'rel-ac62-seasonal-candidate', evidenceRefs: ['E-SEMANTIC-CANDIDATE-001'] },
  },
  {
    id: 'fixture-ac62-source-use-unproven', ac: 'AC6.2', kind: 'source-use', from: 'campaign.hero.title', to: 'PromoCard',
    classification: 'not-proven', evidenceState: 'missing', reason: '未取得可核对的 source-use 关系，不能证明该消费者。',
  },
  {
    id: 'fixture-ac64-consumer-pair-unknown', ac: 'AC6.4', kind: 'consumer-pair', from: 'campaign.hero.title', to: 'ContactHeader',
    classification: 'unknown', evidenceState: 'missing', reason: 'consumer pair 的页面身份未完成配对，保守保持 UNKNOWN。',
    source: { path: 'src/pages/contact.tsx', offset: 92, relationId: 'rel-ac64-contact-pair', evidenceRefs: [] },
  },
  {
    id: 'fixture-ac64-consumer-pair-partial', ac: 'AC6.4', kind: 'consumer-pair', from: 'campaign.hero.title', to: 'ProductsHeader',
    classification: 'not-proven', evidenceState: 'partial', reason: '只有一端有证据；跨端关系不满足 consumer pair 完整性。',
    source: { path: 'src/pages/products.tsx', offset: 136, relationId: 'rel-ac64-products-pair', evidenceRefs: ['E-PAIR-LEFT-001'] },
  },
]

const classificationLabel: Record<GraphDiagnosticClassification, string> = {
  'source-proven': 'SOURCE-PROVEN',
  'semantic-candidate': 'SEMANTIC-CANDIDATE',
  unknown: 'UNKNOWN',
  'not-proven': 'NOT PROVEN',
}
const evidenceLabel: Record<GraphDiagnosticEvidenceState, string> = {
  complete: '证据完整', partial: '证据部分存在', missing: '缺少证据', invalid: '数据无效',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeRecord(value: unknown, index: number): GraphEvidenceRecord {
  if (!isRecord(value) || typeof value.id !== 'string' || (value.ac !== 'AC6.2' && value.ac !== 'AC6.4') ||
      (value.kind !== 'source-use' && value.kind !== 'consumer-pair') || typeof value.from !== 'string' || typeof value.to !== 'string') {
    return { id: `invalid-${index}`, ac: 'AC6.2', kind: 'source-use', from: '未知关系', to: '未知消费者', classification: 'not-proven', evidenceState: 'invalid', reason: '诊断记录结构无效，已按未证明处理。' }
  }
  const classification = value.classification === 'source-proven' || value.classification === 'semantic-candidate' || value.classification === 'unknown' || value.classification === 'not-proven' ? value.classification : 'not-proven'
  const evidenceState = value.evidenceState === 'complete' || value.evidenceState === 'partial' || value.evidenceState === 'missing' || value.evidenceState === 'invalid' ? value.evidenceState : 'invalid'
  const source = isRecord(value.source) && typeof value.source.path === 'string' && typeof value.source.offset === 'number' && Number.isSafeInteger(value.source.offset) && typeof value.source.relationId === 'string' && Array.isArray(value.source.evidenceRefs) && value.source.evidenceRefs.every(item => typeof item === 'string')
    ? { path: value.source.path, offset: value.source.offset, relationId: value.source.relationId, evidenceRefs: value.source.evidenceRefs as string[] } : undefined
  const proven = classification === 'source-proven' && evidenceState === 'complete' && Boolean(source?.path && source.relationId && source.evidenceRefs.length)
  return { id: value.id, ac: value.ac, kind: value.kind, from: value.from, to: value.to, classification: proven ? classification : classification === 'source-proven' ? 'not-proven' : classification, evidenceState: proven ? evidenceState : classification === 'source-proven' ? 'invalid' : evidenceState, reason: typeof value.reason === 'string' ? value.reason : classification === 'source-proven' && !proven ? '缺少完整证据锚点，不能标记为已证明。' : undefined, source }
}

export function GraphEvidenceDiagnostics({ records = graphEvidenceDiagnosticFixture, fixtureName = 'M3-P1 开发 Fixture · 只读诊断' }: { records?: readonly unknown[]; fixtureName?: string }) {
  const normalized = records.map(normalizeRecord)
  return <section className="graph-evidence-diagnostics" data-testid="graph-evidence-diagnostics" aria-labelledby="graph-evidence-diagnostics-title">
    <header className="graph-evidence-diagnostics-header"><div><span className="eyebrow">GRAPH EVIDENCE / READ ONLY</span><h2 id="graph-evidence-diagnostics-title">关系证据诊断</h2><p>逐条查看来源、证据等级和未证明原因。</p></div><span className="graph-evidence-fixture-badge">{fixtureName}</span></header>
    <p className="graph-evidence-boundary" role="note">开发 Fixture 仅用于界面预研，不构成 B v5、SourceGraph、授权或 Verification 证明；本面板没有编辑、升级证据或 Apply 操作。</p>
    <div className="graph-evidence-list">{normalized.map(record => <article className={`graph-evidence-card certainty-${record.classification}`} key={record.id} data-testid={`graph-evidence-${record.id}`}>
      <div className="graph-evidence-card-top"><span className="graph-evidence-ac">{record.ac} · {record.kind === 'source-use' ? 'source-use' : 'consumer pair'}</span><span className={`graph-evidence-status status-${record.classification}`} data-testid={`graph-evidence-status-${record.id}`}>{classificationLabel[record.classification]}</span></div>
      <h3>{record.from} <span aria-hidden="true">→</span> {record.to}</h3>
      <p className="graph-evidence-state">{evidenceLabel[record.evidenceState]}{record.reason ? ` · ${record.reason}` : ''}</p>
      <dl className="graph-evidence-meta">
        <div><dt>关系 ID</dt><dd><code>{record.source?.relationId ?? '未提供'}</code></dd></div>
        <div><dt>来源路径</dt><dd><code>{record.source?.path ?? '未提供'}</code></dd></div>
        <div><dt>offset</dt><dd><code>{record.source?.offset ?? '未提供'}</code></dd></div>
      </dl>
      <details><summary>证据引用（{record.source?.evidenceRefs.length ?? 0}）</summary>{record.source?.evidenceRefs.length ? <ul>{record.source.evidenceRefs.map(ref => <li key={ref}><code>{ref}</code></li>)}</ul> : <p>没有可核对的证据引用。</p>}</details>
    </article>)}</div>
  </section>
}
