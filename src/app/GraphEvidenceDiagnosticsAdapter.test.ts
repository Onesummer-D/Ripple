import { describe, expect, it } from 'vitest'
import { adaptSourceGraphEvidenceForDiagnostics } from './GraphEvidenceDiagnosticsAdapter'
import { projectSourceGraphEvidence } from '../core/sourcegraph-evidence-projection'
import type { GraphDigestV2 } from '../core/graph-identity-v2'

const sourceUse = { path: 'src/theme.css', charOffset: 5, byteOffset: 5, offsetUnit: 'code-unit' as const }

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
  it('preserves source-proven, candidate and unknown without adding trust', () => {
    const value = graph()
    const projection = projectSourceGraphEvidence(value, [
      { edgeId: 'reads:accent', displayStatus: 'source-proven', reasonCode: 'source-anchor-validated', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'reads:accent', sourceUse },
      { edgeId: 'uses:accent', displayStatus: 'semantic-candidate', reasonCode: 'static-owner-candidate', evidenceRefs: [] },
      { edgeId: 'unknown:accent', displayStatus: 'unknown', reasonCode: 'consumer-not-proven', evidenceRefs: ['b-v5:unknown-1'] },
    ])
    const result = adaptSourceGraphEvidenceForDiagnostics(value, projection, [
      { relationId: 'reads:accent', ac: 'AC6.2', kind: 'source-use', from: 'theme.css', to: '--accent' },
      { relationId: 'uses:accent', ac: 'AC6.2', kind: 'source-use', from: '--accent', to: 'token-use' },
      { relationId: 'unknown:accent', ac: 'AC6.4', kind: 'consumer-pair', from: 'campaign.hero.title', to: 'ContactHeader' },
    ])
    expect(result.status).toBe('ok')
    expect(result.records.find(record => record.id === 'evidence:reads:accent')?.classification).toBe('source-proven')
    expect(result.records.find(record => record.id === 'evidence:uses:accent')?.classification).toBe('semantic-candidate')
    expect(result.records.find(record => record.id === 'evidence:unknown:accent')?.classification).toBe('unknown')
    const sourceProven = result.records.find(record => record.id === 'evidence:reads:accent')!
    expect(sourceProven.evidenceState).toBe('missing')
    expect(sourceProven).not.toHaveProperty('trusted')
    expect(sourceProven).not.toHaveProperty('authorizationEligible')
  })

  it('downgrades runtime and unavailable states instead of inventing proof', () => {
    const value = graph()
    value.edges[0].certainty = 'runtime-observed'
    value.sourceMappings = []
    const projection = projectSourceGraphEvidence(value, [
      { edgeId: 'reads:accent', displayStatus: 'runtime-observed', reasonCode: 'runtime-observed', evidenceRefs: [] },
    ])
    const result = adaptSourceGraphEvidenceForDiagnostics(value, projection)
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
