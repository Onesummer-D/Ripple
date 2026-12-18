import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Bv5EvidenceDiagnostics, normalizeBv5EvidenceDataset } from './Bv5EvidenceDiagnostics'

function toDataset(value: unknown): { data?: unknown; verified: boolean; error?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { verified: false, error: '联合回放结果缺失。' }
  const envelope = value as Record<string, unknown>
  const joint = envelope.jointVerification as Record<string, unknown> | undefined
  const records = Array.isArray(envelope.records) ? envelope.records : []
  if (envelope.replayStatus !== 'matched' || joint?.status !== 'matched' || records.length !== 270) return { verified: false, error: 'D/C 联合回放未通过，已保守拒绝展示。' }
  const grouped = { AC6_2: { records: [] as unknown[] }, AC6_4: { records: [] as unknown[] } }
  const keys = new Set<string>()
  for (const item of records) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { verified: false, error: '联合结果包含非法记录。' }
    const row = item as Record<string, unknown>
    const display = row.display
    const pointer = typeof row.sourcePointer === 'string' ? row.sourcePointer : ''
    if (!display || typeof display !== 'object' || Array.isArray(display) || !pointer) return { verified: false, error: '联合结果缺少原始展示字段。' }
    const ac = row.ac === 'AC6.2' ? 'AC6_2' : row.ac === 'AC6.4' ? 'AC6_4' : undefined
    if (!ac || keys.has(`${ac}:${pointer}`)) return { verified: false, error: '联合结果存在未知或重复身份。' }
    keys.add(`${ac}:${pointer}`)
    grouped[ac].records.push({ ...(display as Record<string, unknown>), sourcePointer: pointer, rowId: null, identityStatus: 'evidence-unavailable' })
  }
  const data = { records: grouped, counts: { AC6_2: { total: 123, strictCovered: 34 }, AC6_4: { total: 147, strictAnchored: 34, unknown: 113 } } }
  const normalized = normalizeBv5EvidenceDataset(data)
  return normalized.status === 'ready' ? { data, verified: true } : { verified: false, error: normalized.error }
}

function Fixture() {
  const [state, setState] = useState<{ data?: unknown; verified: boolean; error?: string }>({ verified: false })
  useEffect(() => {
    fetch('/m3-p2-joint-replay-result.json', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`)))
      .then(value => setState(toDataset(value)))
      .catch(error => setState({ verified: false, error: `联合结果不可用：${error instanceof Error ? error.message : String(error)}` }))
  }, [])
  return <Bv5EvidenceDiagnostics data={state.data} sourceId="m3-p2-joint-replay" archiveVerification={state.verified ? 'matched' : 'unavailable'} jointVerified={state.verified} />
}

const root = document.getElementById('root')
if (!root) throw new Error('B v5 diagnostic fixture root is missing')
createRoot(root).render(<StrictMode><Fixture /></StrictMode>)
