import { describe, expect, it } from 'vitest'
import matrix from '../../docs/acceptance/m3-ac62-ac64-status-matrix.json'

describe('M3 D evidence detail contract', () => {
  it('reads all 123/147 details without inventing row identity or strict proof', () => {
    const ac62 = matrix.records.AC6_2.records
    const ac64 = matrix.records.AC6_4.records
    expect(ac62).toHaveLength(123)
    expect(ac64).toHaveLength(147)
    expect([...ac62, ...ac64].every(record => record.rowId === null)).toBe(true)
    expect([...ac62, ...ac64].every(record => record.identityStatus === 'evidence-unavailable')).toBe(true)
    expect([...ac62, ...ac64].every(record => record.strictSourceProof === 'not-established')).toBe(true)
    expect(ac62.every(record => record.evidenceKind === 'coverage-detail' && record.displayStatus === 'not-proven')).toBe(true)
    expect(ac64.every(record => record.evidenceKind === 'consumer-pair-detail' && record.displayStatus === 'not-proven')).toBe(true)
  })

  it('keeps the summary classification separate from row-level display state', () => {
    expect(matrix.counts.AC6_2.classification).toEqual({
      unsafeOldAssociation: 51,
      validSemanticCandidate: 13,
      unsupportedUnknown: 25,
      implementationRegression: 0,
    })
    expect(matrix.counts.AC6_4.strictAnchored).toBe(34)
    expect(matrix.counts.AC6_4.unknown).toBe(113)
    expect(matrix.records.AC6_2.doNotInferClassificationFromCount).toBe(true)
    expect(matrix.records.AC6_4.doNotInferClassificationFromCount).toBe(true)
  })
})
