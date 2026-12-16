import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const REPLAY_DOMAIN = 'ripple/m3-b-v5-evidence-replay/v1\0'
const EXPECTED_SOURCE_PATH = 'docs/acceptance/2026-10-30/acp6-b11-static-owner/b11-v5-final34d2.json'
const EXPECTED_PROJECT_SHA = 'b244f857457d2a07f118155602eef9097fd322bd'
const EXPECTED_ANALYZER_SHA = '34d2a22e696c9eb1af15d5cd9800cf76b7cf7883'
const EXPECTED_GENERATOR = 'scripts/b-css-token-probe.mjs (v5)'
const EXPECTED_MATRIX_VERSION = 'm3-evidence-diagnostics/v1'
const EXPECTED_MATRIX_BASELINE = 'd066bf8044166faf0ca0b063ed1bdc9d2825e2aa'

export const FROZEN_B_V5_ARTIFACT_SHA256 = Object.freeze([
  '859d74b78613865d7757deff4f87e7c5fb3ac345d1046466fd8956e2753c853a',
  'a93cab1562417d3bda4c93aed8970c32440df1abd02dd2e275f27c76b1e9937e',
] as const)

export const FROZEN_M3_EVIDENCE_MATRIX_SHA256 = Object.freeze([
  '5e0a74fa1436850f2a92639bda5e55486750c6a58a9fff10b2cd989744a97c4c',
  '6781caedcc93ffb9155b44490b5074d9ff438a12376365cb0e40c0d8d21a182a',
] as const)

type JsonRecord = Record<string, unknown>
type AcType = 'AC6.2' | 'AC6.4'

export type ReplayCheck = 'matched' | 'mismatch' | 'unavailable' | 'not-present'

export interface Bv5ReplayRecord {
  readonly replayId: string
  readonly originalRowId: null
  readonly ac: AcType
  readonly originalSourcePath: string
  readonly sourcePointer: string
  readonly sourcePointerStatus: ReplayCheck
  readonly recordContentStatus: ReplayCheck
  readonly graphStructureStatus: ReplayCheck
  readonly sourceDigestStatus: 'unavailable'
  readonly hostProvenanceStatus: 'not-established'
  readonly producerProvenanceStatus: 'not-established'
  readonly originalStatus: string
  readonly strictSourceProof: 'not-established'
  readonly rawPayloadSha256: string
  readonly reasons: readonly string[]
}

export interface Bv5ReplaySummary {
  readonly ac62: { readonly total: 123; readonly strictCovered: 34; readonly unproven: 89 }
  readonly ac64: { readonly total: 147; readonly strictAnchored: 34; readonly unknown: 113 }
  readonly originalRowIdsMissing: 270
}

export interface Bv5EvidenceReplayResult {
  readonly status: 'matched' | 'rejected'
  readonly artifactSha256: string
  readonly matrixSha256: string
  readonly artifactVersionStatus: ReplayCheck
  readonly sourceDigestStatus: 'unavailable'
  readonly graphEvidenceStatus: 'content-only'
  readonly hostProvenanceStatus: 'not-established'
  readonly producerProvenanceStatus: 'not-established'
  readonly summary: Bv5ReplaySummary
  readonly records: readonly Bv5ReplayRecord[]
  readonly errors: readonly string[]
}

export interface Bv5EvidenceReplayInput {
  readonly artifactBytes: Uint8Array
  readonly matrixBytes: Uint8Array
  /** The frozen B archive has no sourceDigest; caller claims are rejected. */
  readonly claimedSourceDigest?: string
}

export interface Bv5EvidenceReplayFilesInput {
  readonly artifactPath: string
  readonly matrixPath: string
  readonly claimedSourceDigest?: string
}

interface ParsedPointer {
  ac: AcType
  declarationSetIndex?: number
  sourceUseIndex?: number
  consumerPairIndex?: number
}

function sha256(value: Uint8Array | string): string {
  return createHash('sha256').update(value).digest('hex')
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('non-finite-number')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (!isRecord(value)) throw new Error('non-json-value')
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
}

function sameJson(left: unknown, right: unknown): boolean {
  try {
    return canonicalJson(left) === canonicalJson(right)
  } catch {
    return false
  }
}

function asRecord(value: unknown): JsonRecord | undefined {
  return isRecord(value) ? value : undefined
}

function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined
}

function asNonNegativeInteger(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : undefined
}

function parseJson(bytes: Uint8Array, label: string, errors: string[]): unknown {
  try {
    return JSON.parse(Buffer.from(bytes).toString('utf8')) as unknown
  } catch {
    errors.push(`${label}-json-invalid`)
    return undefined
  }
}

function parseSourcePointer(pointer: unknown): ParsedPointer | undefined {
  if (typeof pointer !== 'string') return undefined
  const ac62 = /^\/acceptance\/items\[id=AC6\.2\]\/detail\/declarationSetCoverage\[(\d+)\]\/sourceUseCoverage\[(\d+)\]$/.exec(pointer)
  if (ac62) {
    return { ac: 'AC6.2', declarationSetIndex: Number(ac62[1]), sourceUseIndex: Number(ac62[2]) }
  }
  const ac64 = /^\/acceptance\/items\[id=AC6\.4\]\/detail\/anchoredConsumerPairs\[(\d+)\]$/.exec(pointer)
  return ac64 ? { ac: 'AC6.4', consumerPairIndex: Number(ac64[1]) } : undefined
}

function acceptanceItem(artifact: JsonRecord, id: AcType): JsonRecord | undefined {
  const acceptance = asRecord(artifact.acceptance)
  const items = asArray(acceptance?.items)
  return asRecord(items?.find(item => asRecord(item)?.id === id))
}

function resolvePointer(artifact: JsonRecord, parsed: ParsedPointer): { raw: JsonRecord; parent?: JsonRecord } | undefined {
  const detail = asRecord(acceptanceItem(artifact, parsed.ac)?.detail)
  if (!detail) return undefined
  if (parsed.ac === 'AC6.2') {
    const sets = asArray(detail.declarationSetCoverage)
    const parent = asRecord(sets?.[parsed.declarationSetIndex ?? -1])
    const raw = asRecord(asArray(parent?.sourceUseCoverage)?.[parsed.sourceUseIndex ?? -1])
    return raw ? { raw, parent } : undefined
  }
  const raw = asRecord(asArray(detail.anchoredConsumerPairs)?.[parsed.consumerPairIndex ?? -1])
  return raw ? { raw } : undefined
}

function replayId(artifactSha256: string, ac: AcType, pointer: string, rawDigest: string): string {
  return `m3-b-v5-replay:${sha256(`${REPLAY_DOMAIN}${canonicalJson([artifactSha256, ac, pointer, rawDigest])}`)}`
}

function pushMismatch(errors: string[], pointer: string, field: string): void {
  errors.push(`record-content-mismatch:${pointer}:${field}`)
}

function validateCommonRecord(record: JsonRecord, pointer: string, errors: string[]): boolean {
  let matched = true
  if (record.rowId !== null) {
    errors.push(`forged-diagnostic-id:${pointer}`)
    matched = false
  }
  if ('diagnosticId' in record || 'replayId' in record || 'projectionId' in record
    || 'displayId' in record || 'trusted' in record || 'sourceProven' in record) {
    errors.push(`unsupported-trust-or-diagnostic-claim:${pointer}`)
    matched = false
  }
  const checks: Array<[string, unknown]> = [
    ['identityStatus', 'evidence-unavailable'],
    ['sourcePath', EXPECTED_SOURCE_PATH],
    ['strictSourceProof', 'not-established'],
    ['displayStatus', 'not-proven'],
  ]
  for (const [field, expected] of checks) {
    if (record[field] !== expected) {
      pushMismatch(errors, pointer, field)
      matched = false
    }
  }
  if ('classification' in record) {
    errors.push(`per-row-aggregate-classification-forbidden:${pointer}`)
    matched = false
  }
  return matched
}

function validateAc62Record(record: JsonRecord, resolved: { raw: JsonRecord; parent?: JsonRecord }, parsed: ParsedPointer, pointer: string, errors: string[]): boolean {
  let matched = validateCommonRecord(record, pointer, errors)
  if (!sameJson(record.raw, resolved.raw)) {
    pushMismatch(errors, pointer, 'raw')
    matched = false
  }
  const expectedStatus = resolved.raw.covered === true ? 'covered' : 'uncovered'
  const checks: Array<[string, unknown]> = [
    ['declarationSetIndex', parsed.declarationSetIndex],
    ['token', resolved.parent?.token],
    ['file', resolved.raw.file],
    ['offset', resolved.raw.offset],
    ['byteOffset', resolved.raw.byteOffset],
    ['selector', resolved.raw.selector],
    ['covered', resolved.raw.covered],
    ['evidenceKind', 'coverage-detail'],
    ['originalStatus', expectedStatus],
  ]
  for (const [field, expected] of checks) {
    if (!sameJson(record[field], expected)) {
      pushMismatch(errors, pointer, field)
      matched = false
    }
  }
  return matched
}

function validConsumerEdge(edge: JsonRecord, pair: JsonRecord): boolean {
  const file = pair.file
  const elementOffset = asNonNegativeInteger(pair.elementOffset)
  const from = typeof file === 'string' && elementOffset !== undefined ? `jsx:${file}#${elementOffset}` : undefined
  const sourceUse = asRecord(edge.sourceUse)
  const sourceUses = asArray(pair.sourceUses) ?? []
  if (!from || typeof edge.edgeId !== 'string' || typeof edge.to !== 'string' || !sourceUse) return false
  const useFile = sourceUse.file
  const useIndex = asNonNegativeInteger(sourceUse.index)
  if (typeof useFile !== 'string' || useIndex === undefined) return false
  const expectedId = `css-token-consumer:${edge.to}:token-use:${useFile}#${useIndex}:${from}`
  return edge.edgeId === expectedId
    && edge.from === from
    && edge.consumerId === from
    && sourceUses.some(candidate => sameJson(candidate, sourceUse))
}

function graphStructureStatus(pair: JsonRecord): ReplayCheck {
  const edgeCount = asNonNegativeInteger(pair.edgeCount)
  const edges = asArray(pair.edgeIds)
  if (edgeCount === undefined || !edges || edgeCount !== edges.length) return 'mismatch'
  if (edges.length === 0) return pair.anchored === false ? 'not-present' : 'mismatch'
  return edges.every(edge => {
    const value = asRecord(edge)
    return value ? validConsumerEdge(value, pair) : false
  }) ? 'matched' : 'mismatch'
}

function uncoveredPointers(artifact: JsonRecord, pair: JsonRecord): string[] {
  const detail = asRecord(acceptanceItem(artifact, 'AC6.4')?.detail)
  const uncovered = asArray(detail?.uncoveredConsumerPairs) ?? []
  const result: string[] = []
  uncovered.forEach((candidate, index) => {
    if (sameJson(candidate, pair)) result.push(`/acceptance/items[id=AC6.4]/detail/uncoveredConsumerPairs[${index}]`)
  })
  return result
}

function validateAc64Record(record: JsonRecord, rawPair: JsonRecord, pointer: string, artifact: JsonRecord, errors: string[]): { contentMatched: boolean; graphStatus: ReplayCheck } {
  let matched = validateCommonRecord(record, pointer, errors)
  if (!sameJson(record.raw, rawPair)) {
    pushMismatch(errors, pointer, 'raw')
    matched = false
  }
  const expectedStatus = rawPair.anchored === true ? 'anchored' : 'uncovered'
  const checks: Array<[string, unknown]> = [
    ['anchored', rawPair.anchored],
    ['evidenceKind', 'consumer-pair-detail'],
    ['originalStatus', expectedStatus],
    ['uncoveredSourcePointers', uncoveredPointers(artifact, rawPair)],
  ]
  for (const [field, expected] of checks) {
    if (!sameJson(record[field], expected)) {
      pushMismatch(errors, pointer, field)
      matched = false
    }
  }
  const graphStatus = graphStructureStatus(rawPair)
  if (graphStatus === 'mismatch') errors.push(`graph-structure-mismatch:${pointer}`)
  return { contentMatched: matched, graphStatus }
}

function validateArtifactIdentity(artifact: JsonRecord | undefined, errors: string[]): ReplayCheck {
  if (!artifact) return 'unavailable'
  const project = asRecord(artifact.project)
  const analyzer = asRecord(artifact.aCore)
  const matched = artifact.schemaVersion === 2
    && artifact.generatedBy === EXPECTED_GENERATOR
    && artifact.runMode === 'current-capability-acceptance'
    && project?.sha === EXPECTED_PROJECT_SHA
    && analyzer?.sha === EXPECTED_ANALYZER_SHA
    && analyzer.expectedSha === EXPECTED_ANALYZER_SHA
  if (!matched) errors.push('artifact-version-or-identity-mismatch')
  return matched ? 'matched' : 'mismatch'
}

function validateMatrixIdentity(matrix: JsonRecord | undefined, errors: string[]): void {
  if (!matrix) return
  const baseline = asRecord(matrix.baseline)
  const validation = asRecord(matrix.machineValidation)
  const counts = asRecord(matrix.counts)
  const ac62 = asRecord(counts?.AC6_2)
  const ac62Classification = asRecord(ac62?.classification)
  const ac64 = asRecord(counts?.AC6_4)
  const records = asRecord(matrix.records)
  const ac62Records = asRecord(records?.AC6_2)
  const ac64Records = asRecord(records?.AC6_4)
  const source = asArray(matrix.evidenceSources)?.map(asRecord).find(item => item?.path === EXPECTED_SOURCE_PATH)
  if (matrix.document !== 'm3-ac62-ac64-status-matrix'
    || matrix.version !== EXPECTED_MATRIX_VERSION
    || matrix.owner !== 'D'
    || matrix.status !== 'evidence-only'
    || baseline?.commit !== EXPECTED_MATRIX_BASELINE
    || validation?.overall !== true
    || source?.sha256 !== FROZEN_B_V5_ARTIFACT_SHA256[0]
    || source?.checkoutBytesSha256 !== FROZEN_B_V5_ARTIFACT_SHA256[1]
    || source?.gitRef !== EXPECTED_MATRIX_BASELINE
    || ac62?.total !== 123 || ac62?.strictCovered !== 34 || ac62?.unproven !== 89
    || ac62Classification?.unsafeOldAssociation !== 51
    || ac62Classification?.validSemanticCandidate !== 13
    || ac62Classification?.unsupportedUnknown !== 25
    || ac62Classification?.implementationRegression !== 0
    || ac64?.total !== 147 || ac64?.strictAnchored !== 34 || ac64?.unknown !== 113
    || ac62Records?.count !== 123 || ac62Records?.covered !== 34 || ac62Records?.uncovered !== 89
    || ac64Records?.rawPairCount !== 147 || ac64Records?.strictAnchoredCount !== 34 || ac64Records?.unknownCount !== 113) {
    errors.push('matrix-version-or-identity-mismatch')
  }
}

function frozenHashAccepted(actual: string, accepted: readonly string[], label: string, errors: string[]): void {
  if (!accepted.includes(actual)) errors.push(`${label}-sha256-mismatch:${actual}`)
}

function fixedSummary(): Bv5ReplaySummary {
  return {
    ac62: { total: 123, strictCovered: 34, unproven: 89 },
    ac64: { total: 147, strictAnchored: 34, unknown: 113 },
    originalRowIdsMissing: 270,
  }
}

export function replayFrozenBv5Evidence(input: Bv5EvidenceReplayInput): Bv5EvidenceReplayResult {
  const errors: string[] = []
  const artifactSha256 = sha256(input.artifactBytes)
  const matrixSha256 = sha256(input.matrixBytes)
  frozenHashAccepted(artifactSha256, FROZEN_B_V5_ARTIFACT_SHA256, 'artifact', errors)
  frozenHashAccepted(matrixSha256, FROZEN_M3_EVIDENCE_MATRIX_SHA256, 'matrix', errors)

  const artifactValue = parseJson(input.artifactBytes, 'artifact', errors)
  const matrixValue = parseJson(input.matrixBytes, 'matrix', errors)
  const artifact = asRecord(artifactValue)
  const matrix = asRecord(matrixValue)
  if (artifactValue !== undefined && !artifact) errors.push('artifact-root-invalid')
  if (matrixValue !== undefined && !matrix) errors.push('matrix-root-invalid')
  const artifactVersionStatus = validateArtifactIdentity(artifact, errors)
  validateMatrixIdentity(matrix, errors)

  if (input.claimedSourceDigest !== undefined) {
    if (!/^[0-9a-f]{64}$/.test(input.claimedSourceDigest)) errors.push('source-digest-claim-invalid')
    errors.push('source-digest-claim-unverifiable')
  }

  const records: Bv5ReplayRecord[] = []
  const sourcePointers = new Set<string>()
  const replayIds = new Set<string>()
  let covered = 0
  let anchored = 0
  const matrixRecords = asRecord(matrix?.records)
  const groups: Array<[AcType, unknown]> = [
    ['AC6.2', asRecord(matrixRecords?.AC6_2)?.records],
    ['AC6.4', asRecord(matrixRecords?.AC6_4)?.records],
  ]
  for (const [ac, value] of groups) {
    const rows = asArray(value)
    if (!rows) {
      errors.push(`matrix-records-missing:${ac}`)
      continue
    }
    for (const candidate of rows) {
      const row = asRecord(candidate)
      if (!row) {
        errors.push(`matrix-record-invalid:${ac}`)
        continue
      }
      const pointer = typeof row.sourcePointer === 'string' ? row.sourcePointer : '<invalid-source-pointer>'
      const parsed = parseSourcePointer(row.sourcePointer)
      if (!parsed) {
        errors.push(`source-pointer-invalid:${pointer}`)
        continue
      }
      if (parsed.ac !== ac) {
        errors.push(`source-pointer-ac-mismatch:${pointer}`)
        continue
      }
      if (sourcePointers.has(pointer)) {
        errors.push(`source-pointer-duplicate:${pointer}`)
        continue
      }
      sourcePointers.add(pointer)
      if (!artifact) {
        errors.push(`source-pointer-unavailable:${pointer}`)
        continue
      }
      const resolved = resolvePointer(artifact, parsed)
      if (!resolved) {
        errors.push(`source-pointer-not-found:${pointer}`)
        continue
      }
      let contentMatched = false
      let graphStatus: ReplayCheck = 'unavailable'
      if (ac === 'AC6.2') {
        contentMatched = validateAc62Record(row, resolved, parsed, pointer, errors)
        if (resolved.raw.covered === true) covered += 1
      } else {
        const result = validateAc64Record(row, resolved.raw, pointer, artifact, errors)
        contentMatched = result.contentMatched
        graphStatus = result.graphStatus
        if (resolved.raw.anchored === true) anchored += 1
      }
      const rawPayloadSha256 = sha256(canonicalJson(resolved.raw))
      const id = replayId(artifactSha256, ac, pointer, rawPayloadSha256)
      if (replayIds.has(id)) errors.push(`replay-id-duplicate:${id}`)
      replayIds.add(id)
      const reasons = [
        'original-row-id-unavailable',
        'source-digest-unavailable',
        'host-provenance-not-established',
        'producer-provenance-not-established',
      ]
      if (graphStatus === 'not-present') reasons.push('graph-relation-structure-not-present')
      if (graphStatus === 'unavailable') reasons.push('graph-relation-structure-unavailable')
      if (graphStatus === 'matched') reasons.push('graph-relation-structure-content-only')
      records.push({
        replayId: id,
        originalRowId: null,
        ac,
        originalSourcePath: EXPECTED_SOURCE_PATH,
        sourcePointer: pointer,
        sourcePointerStatus: 'matched',
        recordContentStatus: contentMatched ? 'matched' : 'mismatch',
        graphStructureStatus: graphStatus,
        sourceDigestStatus: 'unavailable',
        hostProvenanceStatus: 'not-established',
        producerProvenanceStatus: 'not-established',
        originalStatus: typeof row.originalStatus === 'string' ? row.originalStatus : 'evidence-unavailable',
        strictSourceProof: 'not-established',
        rawPayloadSha256,
        reasons,
      })
    }
  }

  if (records.length !== 270) errors.push(`record-count-mismatch:${records.length}`)
  if (sourcePointers.size !== 270) errors.push(`source-pointer-count-mismatch:${sourcePointers.size}`)
  if (covered !== 34) errors.push(`ac62-covered-count-mismatch:${covered}`)
  if (anchored !== 34) errors.push(`ac64-anchored-count-mismatch:${anchored}`)
  const ac62Count = records.filter(record => record.ac === 'AC6.2').length
  const ac64Count = records.filter(record => record.ac === 'AC6.4').length
  if (ac62Count !== 123) errors.push(`ac62-record-count-mismatch:${ac62Count}`)
  if (ac64Count !== 147) errors.push(`ac64-record-count-mismatch:${ac64Count}`)

  return {
    status: errors.length === 0 ? 'matched' : 'rejected',
    artifactSha256,
    matrixSha256,
    artifactVersionStatus,
    sourceDigestStatus: 'unavailable',
    graphEvidenceStatus: 'content-only',
    hostProvenanceStatus: 'not-established',
    producerProvenanceStatus: 'not-established',
    summary: fixedSummary(),
    records,
    errors: Object.freeze([...new Set(errors)]),
  }
}

export async function replayFrozenBv5EvidenceFiles(input: Bv5EvidenceReplayFilesInput): Promise<Bv5EvidenceReplayResult> {
  const [artifactBytes, matrixBytes] = await Promise.all([
    readFile(input.artifactPath),
    readFile(input.matrixPath),
  ])
  return replayFrozenBv5Evidence({ artifactBytes, matrixBytes, claimedSourceDigest: input.claimedSourceDigest })
}

