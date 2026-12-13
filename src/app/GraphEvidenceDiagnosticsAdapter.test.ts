import { describe, expect, it } from 'vitest'
import { adaptSourceGraphEvidenceForDiagnostics, type GraphEvidenceDisplayHint } from './GraphEvidenceDiagnosticsAdapter'
import * as adapterModule from './GraphEvidenceDiagnosticsAdapter'
import { EVIDENCE_PROJECTION_VERSION, projectSourceGraphEvidence } from '../core/sourcegraph-evidence-projection'
import type { GraphDigestV2 } from '../core/graph-identity-v2'

const sourceUse = { path: 'src/theme.css', charOffset: 5, byteOffset: 5, offsetUnit: 'code-unit' as const }

function hint(relationId: string, ac: GraphEvidenceDisplayHint['ac'], kind: GraphEvidenceDisplayHint['kind'], from?: string, to?: string): GraphEvidenceDisplayHint {
  return {
    relationId, ac, kind,
    from: from ?? ({ 'reads:accent': 'file:theme', 'uses:accent': 'token-use:accent', 'unknown:accent': 'token:accent' } as Record<string, string>)[relationId],
    to: to ?? ({ 'reads:accent': 'token-use:accent', 'uses:accent': 'token:accent', 'unknown:accent': 'token-use:accent' } as Record<string, string>)[relationId],
    rawRowId: null,
    projectionId: `${EVIDENCE_PROJECTION_VERSION}:evidence:${relationId}`,
    displayId: `ui:${relationId}`,
    ...(relationId === 'unknown:accent' ? { diagnosticBinding: { id: 'b-v5:unknown-1', ac: 'AC6.4' as const, kind: 'consumer-pair' as const } } : {}),
  }
}

function graph(): GraphDigestV2 {
  return {
    graphIdentityVersion: 'sourcegraph-identity/v2', graphSchemaVersion: 'acp6-sourcegraph/v1',
    relationIdentityVersion: 'relation-id/v1', sourceMappingVersion: 'sourcegraph-source-mapping/v1',
    projectId: 'fixture:adapter', sourceDigest: 'a'.repeat(64),
    nodes: [
      { id: 'file:theme', kind: 'file', location: { path: 'src/theme.css' } },
      { id: 'token-use:accent', kind: 'token-use', location: { path: 'src/theme.css', start: 5, end: 19, offset: 5, byteOffset: 5 }, byteOffset: 5, value: 'var(--accent)' },
      { id: 'token:accent', kind: 'token', label: '--accent', value: '#abc' },
    ],
    edges: [
      { id: 'reads:accent', from: 'file:theme', to: 'token-use:accent', kind: 'reads', certainty: 'source-proven', evidenceRefs: [], sourceUse },
      { id: 'uses:accent', from: 'token-use:accent', to: 'token:accent', kind: 'uses-token', certainty: 'semantic-candidate', evidenceRefs: [] },
      { id: 'unknown:accent', from: 'token:accent', to: 'token-use:accent', kind: 'semantic-link', certainty: 'unknown', evidenceRefs: ['b-v5:unknown-1'] },
    ],
    sourceMappings: [{
      projectId: 'fixture:adapter', sourceRef: 'token-use:accent', graphNodeId: 'token-use:accent', sourceAnchorRelationId: 'reads:accent',
      sourceIdentity: `source:${'a'.repeat(64)}:src/theme.css:5:5`, sourceUse,
    }],
    unresolved: [],
  }
}

describe('Graph evidence C-to-F adapter', () => {
  it('does not expose a caller registration entry point', () => {
    expect('registerInternalAdapterRecord' in adapterModule).toBe(false)
  })
  it('preserves three identities and explicit AC mappings without adding trust', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [
      { edgeId: 'reads:accent', displayStatus: 'source-proven', reasonCode: 'source-anchor-validated', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'reads:accent', sourceUse },
      { edgeId: 'uses:accent', displayStatus: 'semantic-candidate', reasonCode: 'static-owner-candidate', evidenceRefs: [] },
      { edgeId: 'unknown:accent', displayStatus: 'unknown', reasonCode: 'consumer-not-proven', evidenceRefs: ['b-v5:unknown-1'], diagnosticBinding: { id: 'b-v5:unknown-1', ac: 'AC6.4', kind: 'consumer-pair' } },
    ])
    const result = adaptSourceGraphEvidenceForDiagnostics(value, projection, [
      hint('reads:accent', 'AC6.2', 'source-use'),
      hint('uses:accent', 'AC6.2', 'source-use'),
      hint('unknown:accent', 'AC6.4', 'consumer-pair'),
    ])
    expect(result.status).toBe('ok')
    expect(result.records.find(record => record.id === 'evidence:reads:accent')?.classification).toBe('source-proven')
    expect(result.records.find(record => record.id === 'evidence:uses:accent')?.classification).toBe('semantic-candidate')
    expect(result.records.find(record => record.id === 'evidence:unknown:accent')?.classification).toBe('unknown')
    const sourceProven = result.records.find(record => record.id === 'evidence:reads:accent')!
    expect(sourceProven.ac).toBe('AC6.2')
    expect(sourceProven.rawRowId).toBeNull()
    expect(sourceProven.projectionId).toBe(`${EVIDENCE_PROJECTION_VERSION}:evidence:reads:accent`)
    expect(sourceProven.displayId).toBe('ui:reads:accent')
    expect(sourceProven.identityStatus).toBe('evidence-unavailable')
    expect(sourceProven.source?.charOffset).toBe(5)
    expect(sourceProven.source?.byteOffset).toBe(5)
    expect(sourceProven.source?.sourceRef).toBe('token-use:accent')
    expect(sourceProven.source?.sourceAnchorRelationId).toBe('reads:accent')
    expect(sourceProven).not.toHaveProperty('trusted')
    expect(sourceProven).not.toHaveProperty('authorizationEligible')
  })

  it('rejects missing explicit diagnostic mappings instead of inferring AC from edge kind', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [])
    const result = adaptSourceGraphEvidenceForDiagnostics(value, projection, [])
    expect(result).toEqual({ status: 'rejected', records: [], errors: ['diagnostic-mapping-missing:reads:accent'] })
  })

  it('rejects malformed or caller-shaped display hints', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [])
    const malformed = adaptSourceGraphEvidenceForDiagnostics(value, projection, [{
      ...hint('reads:accent', 'AC6.2', 'source-use'), displayId: ' ',
    }])
    expect(malformed).toEqual({ status: 'rejected', records: [], errors: ['invalid-display-hint:reads:accent'] })
  })

  it('discards caller row IDs and keeps the adapter identity unavailable', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [
      { edgeId: 'reads:accent', displayStatus: 'source-proven', reasonCode: 'source-anchor-validated', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'reads:accent', sourceUse },
      { edgeId: 'uses:accent', displayStatus: 'semantic-candidate', reasonCode: 'candidate', evidenceRefs: [] },
      { edgeId: 'unknown:accent', displayStatus: 'unknown', reasonCode: 'consumer-not-proven', evidenceRefs: ['b-v5:unknown-1'], diagnosticBinding: { id: 'b-v5:unknown-1', ac: 'AC6.4', kind: 'consumer-pair' } },
    ])
    const result = adaptSourceGraphEvidenceForDiagnostics(value, projection, [
      { ...hint('reads:accent', 'AC6.2', 'source-use'), rawRowId: 'caller-forged-row' },
      hint('uses:accent', 'AC6.2', 'source-use'),
      hint('unknown:accent', 'AC6.4', 'consumer-pair'),
    ])
    expect(result.status).toBe('ok')
    expect(result.records.every(record => record.rawRowId === null)).toBe(true)
    expect(result.records.every(record => record.identityStatus === 'evidence-unavailable')).toBe(true)
  })

  it('rejects a valid relation paired with forged endpoints or projection identity', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [])
    const forged = adaptSourceGraphEvidenceForDiagnostics(value, projection, [
      hint('reads:accent', 'AC6.2', 'source-use', 'caller:fake', 'token-use:accent'),
      hint('uses:accent', 'AC6.2', 'source-use'),
      { ...hint('unknown:accent', 'AC6.4', 'consumer-pair'), projectionId: 'caller:projection' },
    ])
    expect(forged).toEqual({ status: 'rejected', records: [], errors: ['diagnostic-mapping-mismatch:reads:accent'] })
  })

  it('rejects an AC6.2 relation relabelled as an AC6.4 consumer pair without a B binding', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [])
    const relabelled = adaptSourceGraphEvidenceForDiagnostics(value, projection, [
      hint('reads:accent', 'AC6.4', 'consumer-pair'),
      hint('uses:accent', 'AC6.2', 'source-use'),
      hint('unknown:accent', 'AC6.4', 'consumer-pair'),
    ])
    expect(relabelled).toEqual({ status: 'rejected', records: [], errors: ['diagnostic-mapping-mismatch:reads:accent'] })
  })

  it('downgrades runtime and unavailable states instead of inventing proof', () => {
    const value = graph()
    value.edges[0].certainty = 'runtime-observed'
    value.sourceMappings = []
    const projection = projectSourceGraphEvidence(value, [
      { edgeId: 'reads:accent', displayStatus: 'runtime-observed', reasonCode: 'runtime-observed', evidenceRefs: [] },
    ])
    const runtimeProjection = { ...projection, entries: projection.entries.filter(entry => entry.relationId === 'reads:accent') }
    const result = adaptSourceGraphEvidenceForDiagnostics(value, runtimeProjection, [hint('reads:accent', 'AC6.2', 'source-use')])
    expect(result.status).toBe('ok')
    const runtime = result.records.find(record => record.id === 'evidence:reads:accent')!
    expect(runtime.classification).toBe('not-proven')
    expect(runtime.reason).toContain('runtime-observed-is-not-static-proof')
  })

  it('keeps rejected projection errors visible and does not synthesize records', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [
      { edgeId: 'does-not-exist', displayStatus: 'source-proven', reasonCode: 'forged', evidenceRefs: [] },
    ])
    const result = adaptSourceGraphEvidenceForDiagnostics(value, projection)
    expect(result).toEqual({ status: 'rejected', records: [], errors: ['unknown-edge:does-not-exist'] })
  })
})
