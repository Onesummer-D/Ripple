import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const B_V5_SOURCE_PATH = 'docs/acceptance/2026-10-30/acp6-b11-static-owner/b11-v5-final34d2.json'
export const EXPECTED_B_V5_SHA256 = '859d74b78613865d7757deff4f87e7c5fb3ac345d1046466fd8956e2753c853a'

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function lfSha256(bytes) {
  return sha256(Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'), 'utf8'))
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function uniquePointers(records) {
  const pointers = records.map((record) => record.sourcePointer)
  return pointers.every((pointer) => typeof pointer === 'string') && new Set(pointers).size === pointers.length
}

function auditAc62Record(record, bDetail) {
  const match = record.sourcePointer?.match(/^\/acceptance\/items\[id=AC6\.2\]\/detail\/declarationSetCoverage\[(\d+)\]\/sourceUseCoverage\[(\d+)\]$/)
  const setIndex = match ? Number(match[1]) : -1
  const useIndex = match ? Number(match[2]) : -1
  const sourceSet = bDetail.declarationSetCoverage?.[setIndex]
  const sourceUse = sourceSet?.sourceUseCoverage?.[useIndex]
  const pointerMatched = Boolean(sourceUse)
  const contentMatched = pointerMatched && record.token === sourceSet.token && sameJson(record.raw, sourceUse) &&
    record.file === sourceUse.file && record.offset === sourceUse.offset && record.byteOffset === sourceUse.byteOffset &&
    record.selector === sourceUse.selector && record.covered === sourceUse.covered

  return {
    ac: 'AC6.2',
    rowId: record.rowId ?? null,
    sourcePointer: record.sourcePointer ?? null,
    sourcePointerMatched: pointerMatched,
    recordContentMatched: contentMatched,
    graphRelationStructureMatched: 'not-evaluated-by-D',
    originalRowIdMissing: record.rowId === null,
    hostProducerTrustedSourceEstablished: false,
    displayStatus: record.displayStatus ?? 'evidence-unavailable',
  }
}

function auditAc64Record(record, bDetail) {
  const match = record.sourcePointer?.match(/^\/acceptance\/items\[id=AC6\.4\]\/detail\/anchoredConsumerPairs\[(\d+)\]$/)
  const pairIndex = match ? Number(match[1]) : -1
  const sourcePair = bDetail.anchoredConsumerPairs?.[pairIndex]
  const pointerMatched = Boolean(sourcePair)
  const uncoveredMatches = (record.uncoveredSourcePointers ?? []).map((pointer) => {
    const uncoveredMatch = pointer.match(/^\/acceptance\/items\[id=AC6\.4\]\/detail\/uncoveredConsumerPairs\[(\d+)\]$/)
    const uncoveredPair = uncoveredMatch ? bDetail.uncoveredConsumerPairs?.[Number(uncoveredMatch[1])] : null
    return Boolean(uncoveredPair && sameJson(uncoveredPair, sourcePair))
  })
  const contentMatched = pointerMatched && sameJson(record.raw, sourcePair) && record.anchored === sourcePair.anchored &&
    (record.anchored || (uncoveredMatches.length === 1 && uncoveredMatches[0]))

  return {
    ac: 'AC6.4',
    rowId: record.rowId ?? null,
    sourcePointer: record.sourcePointer ?? null,
    sourcePointerMatched: pointerMatched,
    recordContentMatched: contentMatched,
    uncoveredCrossPointerMatched: record.anchored ? null : uncoveredMatches.length === 1 && uncoveredMatches[0],
    graphRelationStructureMatched: 'not-evaluated-by-D',
    originalRowIdMissing: record.rowId === null,
    hostProducerTrustedSourceEstablished: false,
    originalAnchored: sourcePair?.anchored ?? null,
    displayStatus: record.displayStatus ?? 'evidence-unavailable',
  }
}

export function auditEvidenceMatrix({ sourceBytes, sourceText, matrix }) {
  let sourceGraph
  let sourceParseError = null
  try {
    sourceGraph = JSON.parse(sourceText)
  } catch (error) {
    sourceParseError = String(error)
  }

  const sourceSha256 = lfSha256(sourceBytes)
  const ac62Records = matrix?.records?.AC6_2?.records ?? []
  const ac64Records = matrix?.records?.AC6_4?.records ?? []
  const ac62Detail = sourceGraph?.acceptance?.items?.find((item) => item.id === 'AC6.2')?.detail
  const ac64Detail = sourceGraph?.acceptance?.items?.find((item) => item.id === 'AC6.4')?.detail

  const rows = [
    ...ac62Records.map((record) => auditAc62Record(record, ac62Detail ?? {})),
    ...ac64Records.map((record) => auditAc64Record(record, ac64Detail ?? {})),
  ]
  const counts = {
    AC6_2: {
      records: ac62Records.length,
      covered: ac62Records.filter((record) => record.covered === true).length,
      uncovered: ac62Records.filter((record) => record.covered === false).length,
      uniqueSourcePointers: uniquePointers(ac62Records),
    },
    AC6_4: {
      records: ac64Records.length,
      anchored: ac64Records.filter((record) => record.anchored === true).length,
      unknown: ac64Records.filter((record) => record.anchored === false).length,
      uniqueSourcePointers: uniquePointers(ac64Records),
      uncoveredCrossPointers: ac64Records.filter((record) => !record.anchored).length,
    },
  }

  const allPointersMatched = rows.every((row) => row.sourcePointerMatched)
  const allContentsMatched = rows.every((row) => row.recordContentMatched)
  const allRowIdsNull = rows.every((row) => row.originalRowIdMissing && row.rowId === null)
  const allPointersUnique = counts.AC6_2.uniqueSourcePointers && counts.AC6_4.uniqueSourcePointers
  const allSourcePathsMatched = [...ac62Records, ...ac64Records].every((record) => record.sourcePath === B_V5_SOURCE_PATH)
  const sourceDigest = matrix?.sampleIdentity?.sourceDigest ?? matrix?.sourceDigest ?? null

  return {
    reportVersion: 'm3-b-v5-source-pointer-audit/v1',
    source: {
      path: matrix?.evidenceSources?.[0]?.path ?? B_V5_SOURCE_PATH,
      expectedSha256: EXPECTED_B_V5_SHA256,
      actualSha256: sourceSha256,
      sourceArchiveShaMatched: sourceSha256 === EXPECTED_B_V5_SHA256,
      parseError: sourceParseError,
      graphSourceDigest: sourceDigest,
      graphSourceDigestMatch: sourceDigest === null ? 'unavailable-in-D-matrix' : 'not-compared-by-D-audit',
    },
    distinctions: {
      sourcePointerMatch: 'archive pointer resolves to an existing B entry',
      recordContentMatch: 'D fields and retained raw payload equal the resolved B entry',
      graphRelationStructureMatch: 'not evaluated by D source-pointer audit',
      originalBRowId: 'missing; rowId must remain null',
      hostProducerTrustedSource: 'not established by archive replay',
    },
    counts,
    rows,
    summary: {
      sourceArchiveShaMatched: sourceSha256 === EXPECTED_B_V5_SHA256,
      sourceParseSucceeded: sourceParseError === null,
      allPointersMatched,
      allPointersUnique,
      allContentsMatched,
      allSourcePathsMatched,
      allRowIdsNull,
      aggregateCountsMatched: counts.AC6_2.records === 123 && counts.AC6_2.covered === 34 && counts.AC6_2.uncovered === 89 &&
        counts.AC6_4.records === 147 && counts.AC6_4.anchored === 34 && counts.AC6_4.unknown === 113,
      authorizationGranted: false,
    },
  }
}

export async function runSourcePointerAudit(repositoryRoot = process.cwd()) {
  const sourcePath = path.join(repositoryRoot, B_V5_SOURCE_PATH)
  const matrixPath = path.join(repositoryRoot, 'docs/acceptance/m3-ac62-ac64-status-matrix.json')
  const [sourceBytes, matrixText] = await Promise.all([readFile(sourcePath), readFile(matrixPath, 'utf8')])
  const report = auditEvidenceMatrix({ sourceBytes, sourceText: sourceBytes.toString('utf8'), matrix: JSON.parse(matrixText) })
  return report
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : null
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    const report = await runSourcePointerAudit(process.argv[2] ? path.resolve(process.argv[2]) : process.cwd())
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    if (!report.summary.sourceArchiveShaMatched || !report.summary.sourceParseSucceeded || !report.summary.allPointersMatched ||
      !report.summary.allPointersUnique || !report.summary.allContentsMatched || !report.summary.allSourcePathsMatched ||
      !report.summary.allRowIdsNull || !report.summary.aggregateCountsMatched) {
      process.exitCode = 1
    }
  } catch (error) {
    process.stderr.write(`${String(error)}\n`)
    process.exitCode = 1
  }
}

