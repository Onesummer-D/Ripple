import type { GraphDigestV2, GraphEdge } from '../core/graph-identity-v2'
import type { SourceGraphEvidenceProjection } from '../core/sourcegraph-evidence-projection'
import type {
  GraphDiagnosticEvidenceState,
  GraphDiagnosticKind,
  GraphDiagnosticClassification,
  GraphEvidenceRecord,
} from './GraphEvidenceDiagnostics'

export interface GraphEvidenceDisplayHint {
  relationId: string
  ac: 'AC6.2' | 'AC6.4'
  kind: GraphDiagnosticKind
  from: string
  to: string
}

export interface GraphEvidenceAdapterResult {
  status: 'ok' | 'rejected'
  records: readonly GraphEvidenceRecord[]
  errors: readonly string[]
}

function fallbackKind(edge: GraphEdge): GraphDiagnosticKind {
  return edge.kind === 'reads' || edge.kind === 'renders' ? 'source-use' : 'consumer-pair'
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

/**
 * Converts the content-only C projection into F's read-only presentation shape.
 * It deliberately has no trusted/authorized field and only permits status
 * downgrades: runtime-observed and evidence-unavailable remain not-proven in
 * this fixture UI because the panel has no runtime-proof state.
 */
export function adaptSourceGraphEvidenceForDiagnostics(
  graph: GraphDigestV2,
  projection: SourceGraphEvidenceProjection,
  hints: readonly GraphEvidenceDisplayHint[] = [],
): GraphEvidenceAdapterResult {
  if (projection.status === 'rejected') {
    return { status: 'rejected', records: [], errors: [...projection.errors] }
  }

  const hintByRelation = new Map<string, GraphEvidenceDisplayHint>()
  for (const hint of hints) {
    if (hintByRelation.has(hint.relationId)) {
      return { status: 'rejected', records: [], errors: [`duplicate-display-hint:${hint.relationId}`] }
    }
    hintByRelation.set(hint.relationId, hint)
  }

  const records = projection.entries.map((entry): GraphEvidenceRecord => {
    const edge = graph.edges.find(candidate => candidate.id === entry.relationId)
    if (!edge) {
      return {
        id: `invalid-${entry.relationId}`,
        ac: 'AC6.2',
        kind: 'source-use',
        from: '未知关系',
        to: '未知消费者',
        classification: 'not-proven',
        evidenceState: 'invalid',
        reason: '投影关系不在当前 Graph 中，已降级为未证明。',
      }
    }

    const hint = hintByRelation.get(entry.relationId)
    const classification = displayClassification(entry.displayStatus)
    const state = evidenceState(entry.displayStatus, entry.evidenceRefs)
    const reasons: string[] = []
    if (entry.reasonCode) reasons.push(entry.reasonCode)
    if (!hint) reasons.push('display-hint-missing')
    if (entry.displayStatus === 'runtime-observed') reasons.push('runtime-observed-is-not-static-proof')
    if (entry.displayStatus === 'evidence-unavailable') reasons.push('evidence-unavailable')

    const source = entry.sourceUse
      ? {
          path: entry.sourceUse.path,
          offset: entry.sourceUse.charOffset,
          relationId: entry.relationId,
          evidenceRefs: [...entry.evidenceRefs],
        }
      : undefined

    return {
      id: entry.id,
      ac: hint?.ac ?? (fallbackKind(edge) === 'source-use' ? 'AC6.2' : 'AC6.4'),
      kind: hint?.kind ?? fallbackKind(edge),
      from: hint?.from ?? edge.from,
      to: hint?.to ?? edge.to,
      classification,
      evidenceState: hint ? state : classification === 'source-proven' ? 'invalid' : state,
      reason: reasons.length > 0 ? reasons.join(' · ') : undefined,
      source,
    }
  })

  return { status: 'ok', records, errors: [] }
}
