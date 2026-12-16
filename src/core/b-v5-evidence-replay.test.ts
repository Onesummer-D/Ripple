import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  replayFrozenBv5Evidence,
  replayFrozenBv5EvidenceFiles,
} from './b-v5-evidence-replay'

const artifactPath = resolve(process.cwd(), 'docs/acceptance/2026-10-30/acp6-b11-static-owner/b11-v5-final34d2.json')
const matrixPath = resolve(process.cwd(), 'docs/acceptance/m3-ac62-ac64-status-matrix.json')

type MutableRecord = Record<string, any>

async function frozenBytes(): Promise<{ artifactBytes: Buffer; matrixBytes: Buffer }> {
  const [artifactBytes, matrixBytes] = await Promise.all([readFile(artifactPath), readFile(matrixPath)])
  return { artifactBytes, matrixBytes }
}

function parse(bytes: Uint8Array): MutableRecord {
  return JSON.parse(Buffer.from(bytes).toString('utf8')) as MutableRecord
}

function bytes(value: unknown): Buffer {
  return Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
}

function hasError(result: ReturnType<typeof replayFrozenBv5Evidence>, prefix: string): boolean {
  return result.errors.some(error => error.startsWith(prefix))
}

describe('B v5 frozen evidence offline replay', () => {
  it('replays all 270 materialized details without upgrading trust or original row identity', async () => {
    const result = await replayFrozenBv5EvidenceFiles({ artifactPath, matrixPath })
    expect(result.status).toBe('matched')
    expect(result.errors).toEqual([])
    expect(result.artifactVersionStatus).toBe('matched')
    expect(result.records).toHaveLength(270)
    expect(result.summary).toEqual({
      ac62: { total: 123, strictCovered: 34, unproven: 89 },
      ac64: { total: 147, strictAnchored: 34, unknown: 113 },
      originalRowIdsMissing: 270,
    })
    expect(result.records.filter(record => record.ac === 'AC6.2')).toHaveLength(123)
    expect(result.records.filter(record => record.ac === 'AC6.2' && record.originalStatus === 'covered')).toHaveLength(34)
    expect(result.records.filter(record => record.ac === 'AC6.4')).toHaveLength(147)
    expect(result.records.filter(record => record.ac === 'AC6.4' && record.originalStatus === 'anchored')).toHaveLength(34)
    expect(result.records.filter(record => record.ac === 'AC6.4' && record.originalStatus === 'uncovered')).toHaveLength(113)
    expect(result.records.filter(record => record.ac === 'AC6.4' && record.graphStructureStatus === 'matched')).toHaveLength(34)
    expect(result.records.filter(record => record.ac === 'AC6.4' && record.graphStructureStatus === 'not-present')).toHaveLength(113)
    expect(new Set(result.records.map(record => record.replayId))).toHaveLength(270)
    expect(result.records.every(record => record.originalRowId === null)).toBe(true)
    expect(result.records.every(record => record.strictSourceProof === 'not-established')).toBe(true)
    expect(result.sourceDigestStatus).toBe('unavailable')
    expect(result.graphEvidenceStatus).toBe('content-only')
    expect(result.hostProvenanceStatus).toBe('not-established')
    expect(result.producerProvenanceStatus).toBe('not-established')
  })

  it('is deterministic for the same frozen bytes and does not mutate either input', async () => {
    const input = await frozenBytes()
    const artifactBefore = Buffer.from(input.artifactBytes)
    const matrixBefore = Buffer.from(input.matrixBytes)
    const first = replayFrozenBv5Evidence(input)
    const second = replayFrozenBv5Evidence(input)

    expect(second.records.map(record => record.replayId)).toEqual(first.records.map(record => record.replayId))
    expect(input.artifactBytes).toEqual(artifactBefore)
    expect(input.matrixBytes).toEqual(matrixBefore)
  })

  it('rejects an artifact whose exact source SHA-256 is not frozen', async () => {
    const input = await frozenBytes()
    const changed = Buffer.concat([input.artifactBytes, Buffer.from(' ')])
    const result = replayFrozenBv5Evidence({ artifactBytes: changed, matrixBytes: input.matrixBytes })

    expect(result.status).toBe('rejected')
    expect(hasError(result, 'artifact-sha256-mismatch:')).toBe(true)
  })

  it('rejects a wrong B v5 artifact version even when its JSON remains readable', async () => {
    const input = await frozenBytes()
    const artifact = parse(input.artifactBytes)
    artifact.generatedBy = 'scripts/b-css-token-probe.mjs (v4)'
    const result = replayFrozenBv5Evidence({ artifactBytes: bytes(artifact), matrixBytes: input.matrixBytes })

    expect(result.status).toBe('rejected')
    expect(result.artifactVersionStatus).toBe('mismatch')
    expect(result.errors).toContain('artifact-version-or-identity-mismatch')
  })

  it('rejects missing and duplicate source pointers', async () => {
    const input = await frozenBytes()
    const missing = parse(input.matrixBytes)
    missing.records.AC6_2.records[0].sourcePointer = '/acceptance/items[id=AC6.2]/detail/declarationSetCoverage[999]/sourceUseCoverage[0]'
    const missingResult = replayFrozenBv5Evidence({ artifactBytes: input.artifactBytes, matrixBytes: bytes(missing) })
    expect(hasError(missingResult, 'source-pointer-not-found:')).toBe(true)

    const duplicate = parse(input.matrixBytes)
    duplicate.records.AC6_2.records[1].sourcePointer = duplicate.records.AC6_2.records[0].sourcePointer
    const duplicateResult = replayFrozenBv5Evidence({ artifactBytes: input.artifactBytes, matrixBytes: bytes(duplicate) })
    expect(hasError(duplicateResult, 'source-pointer-duplicate:')).toBe(true)
  })

  it('rejects a source pointer for the wrong AC type', async () => {
    const input = await frozenBytes()
    const matrix = parse(input.matrixBytes)
    matrix.records.AC6_2.records[0].sourcePointer = '/acceptance/items[id=AC6.4]/detail/anchoredConsumerPairs[0]'
    const result = replayFrozenBv5Evidence({ artifactBytes: input.artifactBytes, matrixBytes: bytes(matrix) })

    expect(result.status).toBe('rejected')
    expect(hasError(result, 'source-pointer-ac-mismatch:')).toBe(true)
  })

  it('rejects materialized record drift independently from the source pointer', async () => {
    const input = await frozenBytes()
    const matrix = parse(input.matrixBytes)
    matrix.records.AC6_2.records[0].raw.file = 'src/css/forged.css'
    const result = replayFrozenBv5Evidence({ artifactBytes: input.artifactBytes, matrixBytes: bytes(matrix) })

    expect(result.status).toBe('rejected')
    expect(hasError(result, 'record-content-mismatch:')).toBe(true)
    expect(result.records[0]?.sourcePointerStatus).toBe('matched')
    expect(result.records[0]?.recordContentStatus).toBe('mismatch')
  })

  it('rejects malformed Graph relation structure while keeping it separate from pointer matching', async () => {
    const input = await frozenBytes()
    const artifact = parse(input.artifactBytes)
    const pair = artifact.acceptance.items.find((item: MutableRecord) => item.id === 'AC6.4').detail.anchoredConsumerPairs[0]
    pair.edgeIds[0].from = 'jsx:src/layouts/Elsewhere.jsx#0'
    const result = replayFrozenBv5Evidence({ artifactBytes: bytes(artifact), matrixBytes: input.matrixBytes })

    expect(result.status).toBe('rejected')
    expect(hasError(result, 'graph-structure-mismatch:')).toBe(true)
    const replayed = result.records.find(record => record.sourcePointer.endsWith('anchoredConsumerPairs[0]'))
    expect(replayed?.sourcePointerStatus).toBe('matched')
    expect(replayed?.graphStructureStatus).toBe('mismatch')
  })

  it('rejects a caller-supplied sourceDigest because the frozen archive cannot verify it', async () => {
    const input = await frozenBytes()
    const result = replayFrozenBv5Evidence({
      ...input,
      claimedSourceDigest: '0'.repeat(64),
    })

    expect(result.status).toBe('rejected')
    expect(result.errors).toContain('source-digest-claim-unverifiable')
    expect(result.sourceDigestStatus).toBe('unavailable')
  })

  it('rejects corrupt JSON without treating it as missing evidence success', async () => {
    const input = await frozenBytes()
    const result = replayFrozenBv5Evidence({
      artifactBytes: Buffer.from('{"broken":'),
      matrixBytes: input.matrixBytes,
    })

    expect(result.status).toBe('rejected')
    expect(result.errors).toContain('artifact-json-invalid')
    expect(result.artifactVersionStatus).toBe('unavailable')
  })

  it('rejects a caller-forged original diagnostic ID and trust claim', async () => {
    const input = await frozenBytes()
    const matrix = parse(input.matrixBytes)
    matrix.records.AC6_2.records[0].rowId = 'caller-forged-id'
    matrix.records.AC6_2.records[0].replayId = 'caller-forged-replay-id'
    matrix.records.AC6_2.records[0].trusted = true
    const result = replayFrozenBv5Evidence({ artifactBytes: input.artifactBytes, matrixBytes: bytes(matrix) })

    expect(result.status).toBe('rejected')
    expect(hasError(result, 'forged-diagnostic-id:')).toBe(true)
    expect(hasError(result, 'unsupported-trust-or-diagnostic-claim:')).toBe(true)
    expect(result.records[0]?.originalRowId).toBeNull()
  })

  it('does not assign the aggregate 51/13/25 classification to detail rows', async () => {
    const input = await frozenBytes()
    const matrix = parse(input.matrixBytes)
    matrix.records.AC6_2.records[0].classification = 'unsafe-old-association'
    const result = replayFrozenBv5Evidence({ artifactBytes: input.artifactBytes, matrixBytes: bytes(matrix) })

    expect(result.status).toBe('rejected')
    expect(hasError(result, 'per-row-aggregate-classification-forbidden:')).toBe(true)
  })
})

