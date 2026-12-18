import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { replayFrozenBv5Evidence } from './b-v5-evidence-replay'

const artifactPath = resolve(process.cwd(), 'docs/acceptance/2026-10-30/acp6-b11-static-owner/b11-v5-final34d2.json')
const matrixPath = resolve(process.cwd(), 'docs/acceptance/m3-ac62-ac64-status-matrix.json')

describe('M3-P2 D/C joint replay', () => {
  it('joins all records by AC and sourcePointer and stays content-only', async () => {
    const [artifactBytes, matrixBytes] = await Promise.all([readFile(artifactPath), readFile(matrixPath)])
    const result = replayFrozenBv5Evidence({ artifactBytes, matrixBytes })
    expect(result.status).toBe('matched')
    expect(result.records).toHaveLength(270)
    expect(new Set(result.records.map(record => `${record.ac}:${record.sourcePointer}`)).size).toBe(270)
    expect(result.records.every(record => record.originalRowId === null)).toBe(true)
    expect(result.records.every(record => record.sourceDigestStatus === 'unavailable')).toBe(true)
    expect(result.records.every(record => record.hostProvenanceStatus === 'not-established')).toBe(true)
    expect(result.records.every(record => record.producerProvenanceStatus === 'not-established')).toBe(true)
    expect(result.summary).toEqual({
      ac62: { total: 123, strictCovered: 34, unproven: 89 },
      ac64: { total: 147, strictAnchored: 34, unknown: 113 },
      originalRowIdsMissing: 270,
    })
  })

  it('rejects pointer/content drift as a whole joint result', async () => {
    const [artifactBytes, matrixBytes] = await Promise.all([readFile(artifactPath), readFile(matrixPath)])
    const matrix = JSON.parse(matrixBytes.toString('utf8')) as { records: { AC6_2: { records: Array<Record<string, unknown>> } } }
    matrix.records.AC6_2.records[0].sourcePointer = '/invalid'
    const result = replayFrozenBv5Evidence({ artifactBytes, matrixBytes: Buffer.from(JSON.stringify(matrix)) })
    expect(result.status).toBe('rejected')
    expect(result.records.some(record => record.recordContentStatus === 'mismatch')).toBe(false)
  })
})
