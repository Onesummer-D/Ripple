import type { GraphDigestV2 } from '../core/graph-identity-v2'
import type { SourceGraphEvidenceProjection } from '../core/sourcegraph-evidence-projection'
import type { SourceGraphDiagnosticBinding } from '../core/sourcegraph-evidence-projection'
import type {
  GraphDiagnosticEvidenceState,
  GraphDiagnosticKind,
  GraphDiagnosticClassification,
  GraphEvidenceRecord,
} from './GraphEvidenceDiagnostics'
const internalAdapterRecords = new WeakSet<object>()
export function isInternalAdapterRecord(record: object): boolean { return internalAdapterRecords.has(record) }

export interface GraphEvidenceDisplayHint {
  relationId: string
  /** Explicit B diagnostic association; never inferred from Graph edge kind. */
  ac: 'AC6.2' | 'AC6.4'
  kind: GraphDiagnosticKind
  from: string
  to: string
  /** B row identity is null when the frozen B input did not provide one. */
  rawRowId: string | null
  /** Stable C projection identity and separate UI display identity. */
  projectionId: string
  displayId: string
  /** Explicit B diagnostic association; required for AC6.4 consumer-pair display. */
  diagnosticBinding?: SourceGraphDiagnosticBinding
}

export type GraphEvidenceAdapterRecord = Omit<GraphEvidenceRecord, 'rawRowId'> & {
  rawRowId?: string | null
  identityStatus: 'available' | 'evidence-unavailable'
}

export interface GraphEvidenceAdapterResult {
  status: 'ok' | 'rejected'
  records: readonly GraphEvidenceAdapterRecord[]
  errors: readonly string[]
}

function displayClassification(status: string): GraphDiagnosticClassification {
  if (status === 'source-proven') return 'source-proven'
  if (status === 'semantic-candidate') return 'semantic-candidate'
  if (status === 'unknown') return 'unknown'
  return 'not-proven'
}

function evidenceState(status: string, evidenceRefs: readonly string[]): GraphDiagnosticEvidenceState {
  if (status === 'source-proven' && evidenceRefs.length > 0) return 'complete'
  if (status === 'evidence-unavailable') return 'invalid'
  return evidenceRefs.length > 0 ? 'partial' : 'missing'
}

function validHint(hint: GraphEvidenceDisplayHint): boolean {
  const text = (value: string) => value.length > 0 && value.trim() === value
  return text(hint.relationId)
    && text(hint.from)
    && text(hint.to)
    && text(hint.projectionId)
    && text(hint.displayId)
    && (hint.rawRowId === null || text(hint.rawRowId))
    && (!hint.diagnosticBinding || (text(hint.diagnosticBinding.id)
      && (hint.diagnosticBinding.ac === 'AC6.2' || hint.diagnosticBinding.ac === 'AC6.4')
      && (hint.diagnosticBinding.kind === 'source-use' || hint.diagnosticBinding.kind === 'consumer-pair')))
}

/**
 * Converts the content-only C projection into F's read-only presentation shape.
 * AC6.2/AC6.4 are accepted only from explicit B diagnostic mappings. The
 * adapter never infers a classification from Graph edge kind and emits no
 * trusted or authorization state.
 */
export function adaptSourceGraphEvidenceForDiagnostics(
  graph: GraphDigestV2,
  projection: SourceGraphEvidenceProjection,
  hints: readonly GraphEvidenceDisplayHint[] = [],
): GraphEvidenceAdapterResult {
  if (projection.status === 'rejected') {
    return { status: 'rejected', records: [], errors: [...projection.errors] }
  }

  const graphRelations = new Set(graph.edges.map(edge => edge.id))
  const missingGraphRelation = projection.entries.find(entry => !graphRelations.has(entry.relationId))
  if (missingGraphRelation) {
    return { status: 'rejected', records: [], errors: [`projection-relation-missing:${missingGraphRelation.relationId}`] }
  }

  const hintByRelation = new Map<string, GraphEvidenceDisplayHint>()
  for (const hint of hints) {
    if (!validHint(hint)) {
      return { status: 'rejected', records: [], errors: [`invalid-display-hint:${hint.relationId || 'unknown'}`] }
    }
    if (hintByRelation.has(hint.relationId)) {
      return { status: 'rejected', records: [], errors: [`duplicate-display-hint:${hint.relationId}`] }
    }
    hintByRelation.set(hint.relationId, hint)
  }

  const projectedRelations = new Set(projection.entries.map(entry => entry.relationId))
  for (const hint of hints) {
    if (!projectedRelations.has(hint.relationId)) {
      return { status: 'rejected', records: [], errors: [`diagnostic-mapping-extra:${hint.relationId}`] }
    }
  }
  const missingMapping = projection.entries.find(entry => !hintByRelation.has(entry.relationId))
  if (missingMapping) {
    return { status: 'rejected', records: [], errors: [`diagnostic-mapping-missing:${missingMapping.relationId}`] }
  }

  const edgeByRelation = new Map(graph.edges.map(edge => [edge.id, edge]))
  const invalidHint = projection.entries.find(entry => {
    const hint = hintByRelation.get(entry.relationId)
    const edge = edgeByRelation.get(entry.relationId)
    return !hint || !edge
      || hint.from !== edge.from
      || hint.to !== edge.to
      || hint.projectionId !== entry.projectionId
      || (hint.ac === 'AC6.4' && (!hint.diagnosticBinding || !entry.diagnosticBinding
        || hint.diagnosticBinding.id !== entry.diagnosticBinding.id
        || hint.diagnosticBinding.ac !== 'AC6.4'
        || hint.diagnosticBinding.kind !== 'consumer-pair'
        || !entry.evidenceRefs.includes(entry.diagnosticBinding.id)))
      || (hint.kind === 'consumer-pair' && (!hint.diagnosticBinding || !entry.diagnosticBinding
        || hint.diagnosticBinding.id !== entry.diagnosticBinding.id
        || hint.diagnosticBinding.kind !== 'consumer-pair'
        || !entry.evidenceRefs.includes(entry.diagnosticBinding.id)))
      || (entry.diagnosticBinding && (!hint.diagnosticBinding
        || hint.diagnosticBinding.id !== entry.diagnosticBinding.id
        || hint.diagnosticBinding.ac !== entry.diagnosticBinding.ac
        || hint.diagnosticBinding.kind !== entry.diagnosticBinding.kind))
  })
  if (invalidHint) {
    return { status: 'rejected', records: [], errors: [`diagnostic-mapping-mismatch:${invalidHint.relationId}`] }
  }

  const records = projection.entries.map((entry): GraphEvidenceAdapterRecord => {
    const hint = hintByRelation.get(entry.relationId)
    if (!hint) throw new Error(`diagnostic-mapping-missing:${entry.relationId}`)
    const classification = displayClassification(entry.displayStatus)
    const state = evidenceState(entry.displayStatus, entry.evidenceRefs)
    const reasons: string[] = []
    if (entry.reasonCode) reasons.push(entry.reasonCode)
    if (entry.displayStatus === 'runtime-observed') reasons.push('runtime-observed-is-not-static-proof')
    if (entry.displayStatus === 'evidence-unavailable') reasons.push('evidence-unavailable')

    const source = entry.sourceUse
      ? {
          path: entry.sourceUse.path,
          charOffset: entry.sourceUse.charOffset,
          byteOffset: entry.sourceUse.byteOffset,
          relationId: entry.relationId,
          sourceAnchorRelationId: entry.sourceAnchorRelationId,
          sourceRef: entry.sourceRef,
          evidenceRefs: [...entry.evidenceRefs],
        }
      : undefined

    return {
      id: entry.id,
      displayId: hint.displayId,
      rawRowId: null,
      projectionId: hint.projectionId,
      diagnosticBinding: entry.diagnosticBinding,
      identityStatus: 'evidence-unavailable',
      ac: hint.ac,
      kind: hint.kind,
      from: hint.from,
      to: hint.to,
      classification,
      evidenceState: classification === 'source-proven' && state === 'complete' ? 'partial' : state,
      reason: reasons.length > 0 ? reasons.join(' · ') : undefined,
      source,
    }
  })

  records.forEach(record => internalAdapterRecords.add(record))

  return { status: 'ok', records, errors: [] }
}
