import { toJointDataset } from './bv5JointDataset'
import { FROZEN_B_V5_ARTIFACT_SHA256 } from '../core/b-v5-frozen-hashes'
import { useMemo, useState } from 'react'
import './b-v5-evidence-diagnostics.css'

type AcType = 'AC6.2' | 'AC6.4'
type Tab = AcType

interface Bv5Record {
  ac: AcType
  sourcePointer: string
  sourcePath: string
  rowId: string | null
  identityStatus: string
  originalStatus: string
  displayStatus: string
  evidenceKind: string
  token?: string
  file?: string
  component?: string
  selector?: string
  offset?: number
  byteOffset?: number
  elementOffset?: number
  reason: string
  raw: Record<string, unknown>
}

interface Bv5Dataset {
  records: Record<AcType, Bv5Record[]>
  counts: {
    ac62: { total: number; strict: number }
    ac64: { total: number; strict: number; unknown: number }
  }
}

interface DatasetResult {
  status: 'ready' | 'invalid'
  dataset?: Bv5Dataset
  error?: string
}
export type ArchiveVerification = 'preview' | 'matched' | 'mismatch' | 'unavailable'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function asRecords(value: unknown): Record<string, unknown>[] | undefined {
  return Array.isArray(value) && value.every(isRecord) ? value : undefined
}

function normalizeRecord(value: Record<string, unknown>, ac: AcType): Bv5Record | undefined {
  const sourcePointer = asNonEmptyString(value.sourcePointer)
  const sourcePath = asNonEmptyString(value.sourcePath)
  const originalStatus = asNonEmptyString(value.originalStatus)
  if (!sourcePointer || !sourcePath || !originalStatus || value.rowId !== null) return undefined
  const raw = isRecord(value.raw) ? value.raw : {}
  const token = asNonEmptyString(value.token) ?? asNonEmptyString(raw.token)
  const file = asNonEmptyString(value.file) ?? asNonEmptyString(raw.file)
  const component = asNonEmptyString(value.component) ?? asNonEmptyString(raw.component)
  const selector = asNonEmptyString(value.selector) ?? asNonEmptyString(raw.selector)
  const offset = typeof value.offset === 'number' ? value.offset : typeof raw.offset === 'number' ? raw.offset : undefined
  const byteOffset = typeof value.byteOffset === 'number' ? value.byteOffset : typeof raw.byteOffset === 'number' ? raw.byteOffset : undefined
  const elementOffset = typeof value.elementOffset === 'number' ? value.elementOffset : typeof raw.elementOffset === 'number' ? raw.elementOffset : undefined
  const isUnknownConsumer = ac === 'AC6.4' && originalStatus === 'uncovered'
  const reason = isUnknownConsumer
    ? 'B consumer pair 未锚定；页面关系保持 UNKNOWN，不能升级为 SourceGraph 可信证明。'
    : '静态归档内容可定位；B 内部关系结构与 SourceGraph 可信证明仍需分别判断。'
  return {
    ac,
    sourcePointer,
    sourcePath,
    rowId: null,
    identityStatus: asNonEmptyString(value.identityStatus) ?? 'evidence-unavailable',
    originalStatus,
    displayStatus: asNonEmptyString(value.displayStatus) ?? 'not-proven',
    evidenceKind: asNonEmptyString(value.evidenceKind) ?? 'evidence-unavailable',
    token,
    file,
    component,
    selector,
    offset,
    byteOffset,
    elementOffset,
    reason,
    raw,
  }
}

export function normalizeBv5EvidenceDataset(value: unknown): DatasetResult {
  if (!isRecord(value) || !isRecord(value.records) || !isRecord(value.counts)) {
    return { status: 'invalid', error: '离线回放输入缺失或结构无效，无法安全展示诊断记录。' }
  }
  const ac62Container = isRecord(value.records.AC6_2) ? value.records.AC6_2 : undefined
  const ac64Container = isRecord(value.records.AC6_4) ? value.records.AC6_4 : undefined
  const ac62Rows = asRecords(ac62Container?.records)?.map(record => normalizeRecord(record, 'AC6.2'))
  const ac64Rows = asRecords(ac64Container?.records)?.map(record => normalizeRecord(record, 'AC6.4'))
  const counts = isRecord(value.counts) ? value.counts : undefined
  const ac62Count = isRecord(counts?.AC6_2) ? counts.AC6_2 : undefined
  const ac64Count = isRecord(counts?.AC6_4) ? counts.AC6_4 : undefined
  const pointers = [...(ac62Rows ?? []), ...(ac64Rows ?? [])].map(row => row?.sourcePointer)
  if (!ac62Rows || !ac64Rows || ac62Rows.some(row => !row) || ac64Rows.some(row => !row) || new Set(pointers).size !== pointers.length || !isRecord(ac62Count) || !isRecord(ac64Count)) {
    return { status: 'invalid', error: '离线回放输入包含缺失身份或非法记录，已保守拒绝展示。' }
  }
  const records = { 'AC6.2': ac62Rows as Bv5Record[], 'AC6.4': ac64Rows as Bv5Record[] }
  const summary = {
    ac62Total: Number(ac62Count.total),
    ac62Strict: Number(ac62Count.strictCovered),
    ac64Total: Number(ac64Count.total),
    ac64Strict: Number(ac64Count.strictAnchored),
    ac64Unknown: Number(ac64Count.unknown),
  }
  if (records['AC6.2'].length !== 123 || records['AC6.4'].length !== 147
    || summary.ac62Total !== 123 || summary.ac62Strict !== 34
    || summary.ac64Total !== 147 || summary.ac64Strict !== 34 || summary.ac64Unknown !== 113) {
    return { status: 'invalid', error: '离线回放记录数量不符合已验证的 123/147 合同。' }
  }
  return {
    status: 'ready',
    dataset: {
      records,
      counts: {
        ac62: { total: summary.ac62Total, strict: summary.ac62Strict },
        ac64: { total: summary.ac64Total, strict: summary.ac64Strict, unknown: summary.ac64Unknown },
      },
    },
  }
}

function searchText(record: Bv5Record): string {
  return [record.file, record.token, record.component, record.originalStatus, record.selector, record.sourcePointer]
    .filter(Boolean).join(' ').toLowerCase()
}

function recordStatus(record: Bv5Record): 'UNKNOWN' | 'NOT PROVEN' {
  return record.ac === 'AC6.4' && record.originalStatus === 'uncovered' ? 'UNKNOWN' : 'NOT PROVEN'
}

function formatValue(value: number | string | null | undefined): string {
  return value === undefined || value === null || value === '' ? '未提供' : String(value)
}

export function Bv5EvidenceDiagnostics({ data, sourceId = 'development-fixture', archiveVerification = 'preview', errorMessage }: { data?: unknown; sourceId?: string; archiveVerification?: ArchiveVerification; errorMessage?: string }) {
  return <DiagnosticsView data={data} sourceId={sourceId} errorMessage={errorMessage}
    verification={archiveVerification === 'matched' ? 'preview' : archiveVerification} />
}

export async function renderJointReplay(value: unknown) {
  const result = toJointDataset(value)
  if (!result.verified) throw new Error(result.error)
  const records = (value as {records: unknown[]}).records
  const bytes = new TextEncoder().encode(JSON.stringify(records))
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('')
  // Frozen LF and CRLF artifact bytes give different C replay IDs.
  const expected = (value as {artifactSha256:string}).artifactSha256 === FROZEN_B_V5_ARTIFACT_SHA256[0]
    ? 'c3d2d82396ee5874ff7b6767ff0480159179dc0150ece8e66ae4f4aa27ea2dd5'
    : '33f830f5d2d68a1093df9928a05ca9647ead0d077a27d6091bac0b20d6a980ab'
  if (digest !== expected) throw new Error('联合记录内容摘要不匹配。')
  return <DiagnosticsView data={result.data} sourceId="m3-p2-joint-replay" verification="matched" />
}

function DiagnosticsView({ data, sourceId, errorMessage, verification: effectiveVerification }: {
  data: unknown; sourceId: string; errorMessage?: string; verification: ArchiveVerification
}) {
  const result = useMemo(() => normalizeBv5EvidenceDataset(data), [data])
  const [tab, setTab] = useState<Tab>('AC6.2')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'all' | 'covered' | 'uncovered' | 'anchored'>('all')
  const [selectedPointer, setSelectedPointer] = useState<string | null>(null)

  if (result.status === 'invalid' || !result.dataset) {
    return <section className="bv5-evidence-panel" data-testid="bv5-evidence-diagnostics" data-source-id={sourceId} data-archive-verification={effectiveVerification} aria-labelledby="bv5-evidence-title">
      <header className="bv5-evidence-header"><div><span className="eyebrow">B V5 / OFFLINE READ ONLY</span><h2 id="bv5-evidence-title">真实诊断归档</h2></div><span className="bv5-evidence-source-badge">输入不可用</span></header>
      <p className="bv5-evidence-boundary" role="alert">{errorMessage ?? result.error ?? '回放输入不可用。'} 不根据数组下标、token 名称或 Graph edge 猜测身份。</p>
    </section>
  }

  const records = result.dataset.records[tab]
  const filtered = records.filter(record => {
    const matchesQuery = !query.trim() || searchText(record).includes(query.trim().toLowerCase())
    const matchesStatus = status === 'all' || (status === 'covered' && record.originalStatus === 'covered') || (status === 'anchored' && record.originalStatus === 'anchored') || (status === 'uncovered' && record.originalStatus === 'uncovered')
    return matchesQuery && matchesStatus
  })
  const selected = filtered.find(record => record.sourcePointer === selectedPointer) ?? filtered[0] ?? null

  const verificationLabel = effectiveVerification === 'matched' ? '离线归档核验通过 · content-only' : effectiveVerification === 'mismatch' ? '离线归档核验失败' : effectiveVerification === 'unavailable' ? '联合核验结果未提供' : '冻结 D 明细预览 · 尚未接入联合回放结果'
  return <section className="bv5-evidence-panel" data-testid="bv5-evidence-diagnostics" data-source-id={sourceId} data-archive-verification={effectiveVerification} aria-labelledby="bv5-evidence-title">
    <header className="bv5-evidence-header"><div><span className="eyebrow">B V5 / OFFLINE READ ONLY</span><h2 id="bv5-evidence-title">真实诊断归档</h2><p>浏览 D/C 联合机器结果，不连接 Node 回放器。</p></div><span className="bv5-evidence-source-badge">{verificationLabel}</span></header>
    <p className="bv5-evidence-boundary" role="note">原始 row ID 未提供；归档内容匹配、B 内部关系结构和 SourceGraph 可信证明分开显示。当前界面不提供编辑、Apply、授权确认或证据升级。</p>

    <div className="bv5-evidence-summary" data-testid="bv5-evidence-summary">
      <article><span>AC6.2 严格覆盖</span><strong>{result.dataset.counts.ac62.strict}/{result.dataset.counts.ac62.total}</strong><small>其余保持 NOT PROVEN</small></article>
      <article><span>AC6.4 严格锚定</span><strong>{result.dataset.counts.ac64.strict}/{result.dataset.counts.ac64.total}</strong><small>consumer pair 只读</small></article>
      <article><span>AC6.4 UNKNOWN</span><strong>{result.dataset.counts.ac64.unknown}</strong><small>不升级为来源证明</small></article>
    </div>

    <div className="bv5-evidence-tabs" role="tablist" aria-label="Acceptance 分类">
      {(['AC6.2', 'AC6.4'] as const).map(nextTab => <button key={nextTab} type="button" role="tab" aria-selected={tab === nextTab} className={tab === nextTab ? 'is-active' : ''} data-testid={`bv5-tab-${nextTab}`} onClick={() => { setTab(nextTab); setSelectedPointer(null); setStatus('all') }}>{nextTab} {nextTab === 'AC6.2' ? 'source-use · 123' : 'consumer pair · 147'}</button>)}
    </div>

    <div className="bv5-evidence-filters">
      <label>搜索文件、token、component、originalStatus<input value={query} onChange={event => setQuery(event.target.value)} placeholder="例如 footer.css 或 uncovered" data-testid="bv5-search" /></label>
      <label>原始状态<select value={status} onChange={event => setStatus(event.target.value as typeof status)} data-testid="bv5-status-filter"><option value="all">全部</option><option value="covered">covered</option><option value="anchored">anchored</option><option value="uncovered">uncovered</option></select></label>
    </div>

    <div className="bv5-evidence-browser"><div className="bv5-evidence-list" data-testid="bv5-record-list"><div className="bv5-evidence-list-count">显示 {filtered.length} / {records.length} 条 · row ID 未提供</div>{filtered.map(record => <button key={record.sourcePointer} type="button" className={`bv5-evidence-row ${selected?.sourcePointer === record.sourcePointer ? 'is-selected' : ''}`} data-testid="bv5-evidence-row" onClick={() => setSelectedPointer(record.sourcePointer)}><span className="bv5-evidence-row-status">{recordStatus(record)}</span><span className="bv5-evidence-row-main"><strong>{record.token ?? record.component ?? '未提供'}</strong><small>{record.file ?? '来源文件未提供'} · {record.originalStatus}</small></span><code>{record.sourcePointer}</code></button>)}</div>
      <aside className="bv5-evidence-detail" data-testid="bv5-evidence-detail" aria-live="polite">{selected ? <><div className="bv5-evidence-detail-heading"><span className={`bv5-detail-status status-${recordStatus(selected).toLowerCase().replace(' ', '-')}`}>{recordStatus(selected)}</span><h3>{selected.token ?? selected.component ?? '诊断记录'}</h3></div><dl><div><dt>原始 row ID</dt><dd>未提供</dd></div><div><dt>身份状态</dt><dd>{selected.identityStatus === 'evidence-unavailable' ? '证据不可用' : selected.identityStatus}</dd></div><div><dt>sourcePointer</dt><dd><code>{selected.sourcePointer}</code></dd></div><div><dt>来源路径</dt><dd><code>{selected.sourcePath}</code></dd></div><div><dt>文件 / component</dt><dd><code>{formatValue(selected.file)} / {formatValue(selected.component)}</code></dd></div><div><dt>字符 offset</dt><dd>{formatValue(selected.offset ?? selected.elementOffset)}</dd></div><div><dt>字节 offset</dt><dd>{formatValue(selected.byteOffset)}</dd></div><div><dt>originalStatus</dt><dd>{selected.originalStatus}</dd></div><div><dt>归档内容</dt><dd>已按 sourcePointer 定位，不代表来源授权</dd></div><div><dt>B 内部关系结构</dt><dd>{selected.ac === 'AC6.4' && selected.raw.edgeCount === 0 ? '未提供可核对 edge' : '内容可核对，不等同于 SourceGraph 证明'}</dd></div><div><dt>SourceGraph 可信证明</dt><dd>尚未建立</dd></div></dl><p className="bv5-evidence-reason">诊断原因：{selected.reason}</p></> : <p>没有符合当前筛选条件的记录。</p>}</aside></div>
  </section>
}
