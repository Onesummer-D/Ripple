import {
  validateGraphDigestV2,
  type GraphDigestV2,
  type GraphEdge,
  type GraphSourceMapping,
  type GraphSourceUse,
} from './graph-identity-v2'

export const EVIDENCE_PROJECTION_VERSION = 'sourcegraph-evidence-projection/v1' as const

export type EvidenceDisplayStatus =
  | 'source-proven'
  | 'runtime-observed'
  | 'semantic-candidate'
  | 'unknown'
  | 'not-proven'
  | 'evidence-unavailable'

export interface SourceGraphEvidenceInput {
  edgeId: string
  displayStatus: EvidenceDisplayStatus
  reasonCode: string
  evidenceRefs: readonly string[]
  sourceRef?: string
  sourceAnchorRelationId?: string
  sourceUse?: GraphSourceUse
  /** Optional B diagnostic association; required before exposing consumer-pair detail. */
  diagnosticBinding?: SourceGraphDiagnosticBinding
}

export interface SourceGraphDiagnosticBinding {
  id: string
  ac: 'AC6.2' | 'AC6.4'
  kind: 'source-use' | 'consumer-pair'
}

export interface SourceGraphEvidenceDiagnostic {
  id: string
  projectionId: string
  relationId: string
  relationKind: GraphEdge['kind']
  rawCertainty: GraphEdge['certainty']
  displayStatus: EvidenceDisplayStatus
  evidenceRefs: readonly string[]
  reasonCode: string
  sourceRef?: string
  sourceAnchorRelationId?: string
  sourceUse?: GraphSourceUse
  diagnosticBinding?: SourceGraphDiagnosticBinding
}

export interface SourceGraphEvidenceProjection {
  status: 'ok' | 'rejected'
  entries: readonly SourceGraphEvidenceDiagnostic[]
  errors: readonly string[]
}

/**
 * Content-evidence projection only. A successful result is not a Host Receipt,
 * Producer Evidence, Runtime Identity, Verification, or authorization proof.
 */

const DISPLAY_STATUSES: readonly EvidenceDisplayStatus[] = [
  'source-proven', 'runtime-observed', 'semantic-candidate', 'unknown', 'not-proven', 'evidence-unavailable',
]

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return false
  return Reflect.ownKeys(value).every(key => {
    if (typeof key !== 'string') return false
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    return Boolean(descriptor?.enumerable && 'value' in descriptor)
  })
}

function exactFields(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = Reflect.ownKeys(value)
  return keys.every(key => typeof key === 'string' && allowed.includes(key))
    && keys.length === allowed.length
    && allowed.every(key => keys.includes(key))
}

function validRef(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value
}

function validSourceUse(value: unknown): value is GraphSourceUse {
  return isPlainRecord(value)
    && exactFields(value, ['path', 'charOffset', 'byteOffset', 'offsetUnit'])
    && validRef(value.path)
    && Number.isSafeInteger(value.charOffset) && (value.charOffset as number) >= 0
    && Number.isSafeInteger(value.byteOffset) && (value.byteOffset as number) >= 0
    && value.offsetUnit === 'code-unit'
}

function validDiagnosticBinding(value: unknown): value is SourceGraphDiagnosticBinding {
  return isPlainRecord(value)
    && exactFields(value, ['id', 'ac', 'kind'])
    && validRef(value.id)
    && (value.ac === 'AC6.2' || value.ac === 'AC6.4')
    && (value.kind === 'source-use' || value.kind === 'consumer-pair')
}

function sameSourceUse(left: GraphSourceUse, right: GraphSourceUse): boolean {
  return left.path === right.path
    && left.charOffset === right.charOffset
    && left.byteOffset === right.byteOffset
    && left.offsetUnit === right.offsetUnit
}

function sameRefs(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((ref, index) => ref === right[index])
}

function validInput(value: unknown): value is SourceGraphEvidenceInput {
  if (!isPlainRecord(value)) return false
  const allowed = ['edgeId', 'displayStatus', 'reasonCode', 'evidenceRefs', 'sourceRef', 'sourceAnchorRelationId', 'sourceUse', 'diagnosticBinding']
  if (!Reflect.ownKeys(value).every(key => typeof key === 'string' && allowed.includes(key))) return false
  if (!('edgeId' in value) || !('displayStatus' in value) || !('reasonCode' in value) || !('evidenceRefs' in value)) return false
  if (!validRef(value.edgeId) || !DISPLAY_STATUSES.includes(value.displayStatus as EvidenceDisplayStatus) || !validRef(value.reasonCode)) return false
  if (!Array.isArray(value.evidenceRefs) || value.evidenceRefs.some(ref => !validRef(ref)) || new Set(value.evidenceRefs).size !== value.evidenceRefs.length) return false
  if ('sourceRef' in value && !validRef(value.sourceRef)) return false
  if ('sourceAnchorRelationId' in value && !validRef(value.sourceAnchorRelationId)) return false
  if ('sourceUse' in value && !validSourceUse(value.sourceUse)) return false
  if ('diagnosticBinding' in value && !validDiagnosticBinding(value.diagnosticBinding)) return false
  return true
}

function mappingForSourceRef(mappings: readonly GraphSourceMapping[], sourceRef: string | undefined): GraphSourceMapping | undefined {
  if (!sourceRef) return undefined
  return mappings.find(mapping => mapping.sourceRef === sourceRef)
}

function mappingAssociatesWithEdge(graph: GraphDigestV2, edge: GraphEdge, mapping: GraphSourceMapping): string | undefined {
  const anchor = graph.edges.find(candidate => candidate.id === mapping.sourceAnchorRelationId)
  if (!anchor) return 'source-anchor-missing'
  const anchorFrom = graph.nodes.find(node => node.id === anchor.from)
  if (!anchorFrom || anchorFrom.kind !== 'file') return 'source-anchor-endpoint-mismatch'
  if (anchor.kind !== 'reads' || anchor.certainty !== 'source-proven' || anchor.to !== mapping.graphNodeId || !anchor.sourceUse || !sameSourceUse(anchor.sourceUse, mapping.sourceUse)) {
    return 'source-anchor-mismatch'
  }
  // A source-proven reads edge is the exact source anchor. Other relation
  // kinds may use the mapping only when they explicitly touch that token-use.
  if (edge.kind === 'reads') return edge.id === anchor.id ? undefined : 'source-edge-mismatch'
  if (edge.from !== mapping.graphNodeId && edge.to !== mapping.graphNodeId) return 'source-edge-unrelated'
  return undefined
}

function sourceProofEdgeError(edge: GraphEdge): string | undefined {
  return edge.certainty === 'source-proven' && edge.kind !== 'reads'
    ? 'source-proof-requires-reads'
    : undefined
}

function baseEntry(edge: GraphEdge, input: SourceGraphEvidenceInput | undefined): SourceGraphEvidenceDiagnostic {
  return {
    id: `evidence:${edge.id}`,
    projectionId: `${EVIDENCE_PROJECTION_VERSION}:evidence:${edge.id}`,
    relationId: edge.id,
    relationKind: edge.kind,
    rawCertainty: edge.certainty,
    displayStatus: input?.displayStatus ?? 'evidence-unavailable',
    evidenceRefs: [...(input?.evidenceRefs ?? edge.evidenceRefs)],
    reasonCode: input?.reasonCode ?? 'evidence-input-missing',
    ...(input?.sourceRef ? { sourceRef: input.sourceRef } : {}),
    ...(input?.sourceAnchorRelationId ? { sourceAnchorRelationId: input.sourceAnchorRelationId } : {}),
    ...(input?.sourceUse ? { sourceUse: { ...input.sourceUse } } : {}),
    ...(input?.diagnosticBinding ? { diagnosticBinding: { ...input.diagnosticBinding } } : {}),
  }
}

function unavailable(entry: SourceGraphEvidenceDiagnostic, reasonCode: string): SourceGraphEvidenceDiagnostic {
  return { ...entry, displayStatus: 'evidence-unavailable', reasonCode, ...(entry.sourceUse ? { sourceUse: { ...entry.sourceUse } } : {}) }
}

function statusMatchesCertainty(status: EvidenceDisplayStatus, certainty: GraphEdge['certainty']): boolean {
  return status === 'not-proven' || status === 'evidence-unavailable' || status === certainty
}

/**
 * Projects a validated content graph plus explicitly labelled diagnostic evidence.
 * This is display-only: it never changes graph certainty, GraphDigest input, or authorization state.
 */
export function projectSourceGraphEvidence(graph: GraphDigestV2, inputs: readonly SourceGraphEvidenceInput[]): SourceGraphEvidenceProjection {
  try {
    validateGraphDigestV2(graph)
  } catch (error) {
    return { status: 'rejected', entries: [], errors: [error instanceof Error ? error.message : 'graph-invalid'] }
  }

  if (!Array.isArray(inputs)) return { status: 'rejected', entries: [], errors: ['evidence-inputs-invalid'] }
  const errors: string[] = []
  const byEdge = new Map<string, SourceGraphEvidenceInput>()
  const graphEdgeIds = new Set(graph.edges.map(edge => edge.id))
  for (const input of inputs) {
    if (!validInput(input)) { errors.push('evidence-input-invalid'); continue }
    if (!graphEdgeIds.has(input.edgeId)) { errors.push(`unknown-edge:${input.edgeId}`); continue }
    if (byEdge.has(input.edgeId)) errors.push(`duplicate-evidence:${input.edgeId}`)
    byEdge.set(input.edgeId, input)
  }
  if (errors.length) return { status: 'rejected', entries: [], errors }

  const mappings = graph.sourceMappings
  const entries = [...graph.edges]
    .sort((left, right) => Buffer.compare(Buffer.from(left.id, 'utf8'), Buffer.from(right.id, 'utf8')))
    .map(edge => {
      const input = byEdge.get(edge.id)
      let entry = baseEntry(edge, input)
      if (!input) return entry
      if (!statusMatchesCertainty(input.displayStatus, edge.certainty)) return unavailable(entry, 'certainty-mismatch')
      if (!sameRefs(input.evidenceRefs, edge.evidenceRefs)) return unavailable(entry, 'evidence-ref-mismatch')
      const sourceProofError = sourceProofEdgeError(edge)
      if (sourceProofError) return unavailable(entry, sourceProofError)

      const mapping = mappingForSourceRef(mappings, input.sourceRef)
      if (input.displayStatus === 'source-proven' && !mapping) return unavailable(entry, 'source-mapping-missing')
      if (input.sourceRef && !mapping) return unavailable(entry, 'source-ref-unmapped')
      if (mapping) {
        if (input.sourceAnchorRelationId !== mapping.sourceAnchorRelationId) return unavailable(entry, 'source-anchor-mismatch')
        if (!input.sourceUse || !sameSourceUse(input.sourceUse, mapping.sourceUse)) return unavailable(entry, 'source-offset-mismatch')
        const associationError = mappingAssociatesWithEdge(graph, edge, mapping)
        if (associationError) return unavailable(entry, associationError)
        entry = {
          ...entry,
          sourceRef: mapping.sourceRef,
          sourceAnchorRelationId: mapping.sourceAnchorRelationId,
          sourceUse: { ...mapping.sourceUse },
          ...(input.diagnosticBinding ? { diagnosticBinding: { ...input.diagnosticBinding } } : {}),
        }
      } else if (input.sourceAnchorRelationId || input.sourceUse) {
        return unavailable(entry, 'source-mapping-missing')
      }
      return entry
    })

  return { status: 'ok', entries, errors: [] }
}
