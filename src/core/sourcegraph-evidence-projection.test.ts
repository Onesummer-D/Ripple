import { describe, expect, it } from 'vitest'
import type { GraphDigestV2, GraphSourceUse } from './graph-identity-v2'
import { projectSourceGraphEvidence } from './sourcegraph-evidence-projection'

const sourceDigest = 'a'.repeat(64)
const sourceUse: GraphSourceUse = { path: 'src/theme.css', charOffset: 5, byteOffset: 5, offsetUnit: 'code-unit' }

function graph(): GraphDigestV2 {
  return {
    graphIdentityVersion: 'sourcegraph-identity/v2',
    graphSchemaVersion: 'acp6-sourcegraph/v1',
    relationIdentityVersion: 'relation-id/v1',
    sourceMappingVersion: 'sourcegraph-source-mapping/v1',
    projectId: 'fixture:projection',
    sourceDigest,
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
      projectId: 'fixture:projection',
      sourceRef: 'token-use:accent',
      graphNodeId: 'token-use:accent',
      sourceAnchorRelationId: 'reads:accent',
      sourceIdentity: `source:${sourceDigest}:src/theme.css:5:5`,
      sourceUse,
    }],
    unresolved: [],
  }
}

describe('sourcegraph evidence projection', () => {
  it('retains source-proven evidence and does not upgrade candidates or unknowns', () => {
    const input = [
      { edgeId: 'reads:accent', displayStatus: 'source-proven' as const, reasonCode: 'source-anchor-validated', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'reads:accent', sourceUse },
      { edgeId: 'uses:accent', displayStatus: 'semantic-candidate' as const, reasonCode: 'static-owner-candidate', evidenceRefs: [] },
      { edgeId: 'unknown:accent', displayStatus: 'unknown' as const, reasonCode: 'consumer-not-proven', evidenceRefs: ['b-v5:unknown-1'] },
    ]
    const result = projectSourceGraphEvidence(graph(), input)
    expect(result.status).toBe('ok')
    expect(result.entries.map(entry => [entry.relationId, entry.displayStatus])).toEqual([
      ['reads:accent', 'source-proven'],
      ['unknown:accent', 'unknown'],
      ['uses:accent', 'semantic-candidate'],
    ])
    expect(result.entries[0].projectionId).toBe('sourcegraph-evidence-projection/v1:evidence:reads:accent')
    expect(result.entries[0].sourceAnchorRelationId).toBe('reads:accent')
    expect(result.entries[0].sourceUse).toEqual(sourceUse)
  })

  it('keeps missing evidence explicitly unavailable without changing raw certainty', () => {
    const result = projectSourceGraphEvidence(graph(), [])
    expect(result.status).toBe('ok')
    expect(result.entries).toHaveLength(3)
    expect(result.entries.every(entry => entry.displayStatus === 'evidence-unavailable')).toBe(true)
    expect(result.entries.find(entry => entry.relationId === 'uses:accent')?.rawCertainty).toBe('semantic-candidate')
  })

  it('degrades contradictory offsets and anchors conservatively', () => {
    const result = projectSourceGraphEvidence(graph(), [
      { edgeId: 'reads:accent', displayStatus: 'source-proven', reasonCode: 'source-anchor-validated', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'wrong-anchor', sourceUse: { ...sourceUse, byteOffset: 99 } },
    ])
    expect(result.status).toBe('ok')
    const entry = result.entries.find(item => item.relationId === 'reads:accent')!
    expect(entry.displayStatus).toBe('evidence-unavailable')
    expect(entry.reasonCode).toBe('source-anchor-mismatch')
    expect(entry.rawCertainty).toBe('source-proven')
  })

  it('reports an input edge that is absent from the graph instead of ignoring it', () => {
    const result = projectSourceGraphEvidence(graph(), [
      { edgeId: 'reads:missing', displayStatus: 'source-proven', reasonCode: 'missing-edge', evidenceRefs: [] },
    ])
    expect(result.status).toBe('rejected')
    expect(result.errors).toContain('unknown-edge:reads:missing')
  })

  it('rejects a valid mapping attached to a different reads edge', () => {
    const value = graph()
    value.edges.push({ id: 'reads:other', from: 'file:theme', to: 'token-use:accent', kind: 'reads', certainty: 'source-proven', evidenceRefs: [], sourceUse })
    const result = projectSourceGraphEvidence(value, [
      { edgeId: 'reads:other', displayStatus: 'source-proven', reasonCode: 'source-anchor-validated', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'reads:accent', sourceUse },
    ])
    const entry = result.entries.find(item => item.relationId === 'reads:other')
    expect(entry?.displayStatus).toBe('evidence-unavailable')
    expect(entry?.reasonCode).toBe('source-edge-mismatch')
  })

  it('rejects relation endpoint mismatch before exposing source evidence', () => {
    const value = graph()
    value.nodes.push({ id: 'file:other', kind: 'file', location: { path: 'src/other.css' } })
    value.edges.push({ id: 'reads:other', from: 'file:other', to: 'token:accent', kind: 'reads', certainty: 'source-proven', evidenceRefs: [], sourceUse })
    const result = projectSourceGraphEvidence(value, [
      { edgeId: 'reads:other', displayStatus: 'source-proven', reasonCode: 'source-anchor-validated', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'reads:accent', sourceUse },
    ])
    const entry = result.entries.find(item => item.relationId === 'reads:other')
    expect(entry?.displayStatus).toBe('evidence-unavailable')
    expect(entry?.reasonCode).toBe('source-edge-mismatch')
  })

  it('rejects evidence references that do not match the graph edge', () => {
    const result = projectSourceGraphEvidence(graph(), [
      { edgeId: 'unknown:accent', displayStatus: 'unknown', reasonCode: 'wrong-evidence', evidenceRefs: ['other:evidence'] },
    ])
    const entry = result.entries.find(item => item.relationId === 'unknown:accent')
    expect(entry?.displayStatus).toBe('evidence-unavailable')
    expect(entry?.reasonCode).toBe('evidence-ref-mismatch')
  })

  it('rejects duplicate evidence and malformed graph inputs without mutation', () => {
    const value = graph()
    const before = JSON.stringify(value)
    const duplicate = projectSourceGraphEvidence(value, [
      { edgeId: 'uses:accent', displayStatus: 'semantic-candidate', reasonCode: 'a', evidenceRefs: [] },
      { edgeId: 'uses:accent', displayStatus: 'semantic-candidate', reasonCode: 'b', evidenceRefs: [] },
    ])
    expect(duplicate.status).toBe('rejected')
    expect(duplicate.errors).toContain('duplicate-evidence:uses:accent')
    expect(JSON.stringify(value)).toBe(before)

    const malformed = projectSourceGraphEvidence(value, [{ edgeId: 'uses:accent', displayStatus: 'source-proven', reasonCode: 'a', evidenceRefs: ['not-on-edge'], sourceUse: { ...sourceUse, charOffset: -1 } } as never])
    expect(malformed.status).toBe('rejected')
    expect(JSON.stringify(value)).toBe(before)
  })

  it('rejects a certainty upgrade even when the relation ID is valid', () => {
    const result = projectSourceGraphEvidence(graph(), [
      { edgeId: 'uses:accent', displayStatus: 'source-proven', reasonCode: 'forged-proof', evidenceRefs: [] },
    ])
    const entry = result.entries.find(item => item.relationId === 'uses:accent')!
    expect(entry.displayStatus).toBe('evidence-unavailable')
    expect(entry.reasonCode).toBe('certainty-mismatch')
  })

  it('does not treat source-proven uses-token as a source-use or consumer proof', () => {
    const value = graph()
    value.edges[1].certainty = 'source-proven'
    const result = projectSourceGraphEvidence(value, [
      { edgeId: 'uses:accent', displayStatus: 'source-proven', reasonCode: 'forged-consumer-proof', evidenceRefs: [] },
    ])
    const entry = result.entries.find(item => item.relationId === 'uses:accent')!
    expect(entry.displayStatus).toBe('evidence-unavailable')
    expect(entry.reasonCode).toBe('source-proof-requires-reads')
  })

  it('does not treat a source-proven semantic-link as a consumer-pair proof', () => {
    const value = graph()
    value.edges[2].certainty = 'source-proven'
    const result = projectSourceGraphEvidence(value, [
      { edgeId: 'unknown:accent', displayStatus: 'source-proven', reasonCode: 'forged-consumer-proof', evidenceRefs: ['b-v5:unknown-1'] },
    ])
    const entry = result.entries.find(item => item.relationId === 'unknown:accent')!
    expect(entry.displayStatus).toBe('evidence-unavailable')
    expect(entry.reasonCode).toBe('source-proof-requires-reads')
  })

  it('preserves source anchor identity separately from the current relation', () => {
    const result = projectSourceGraphEvidence(graph(), [
      { edgeId: 'uses:accent', displayStatus: 'semantic-candidate', reasonCode: 'candidate', evidenceRefs: [], sourceRef: 'token-use:accent', sourceAnchorRelationId: 'reads:accent', sourceUse },
    ])
    const entry = result.entries.find(item => item.relationId === 'uses:accent')!
    expect(entry.relationId).toBe('uses:accent')
    expect(entry.sourceAnchorRelationId).toBe('reads:accent')
    expect(entry.sourceRef).toBe('token-use:accent')
    expect(entry.displayStatus).toBe('semantic-candidate')
  })
})
