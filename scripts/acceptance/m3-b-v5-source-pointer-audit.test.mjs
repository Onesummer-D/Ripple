import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditEvidenceMatrix, B_V5_SOURCE_PATH, EXPECTED_B_V5_SHA256 } from './m3-b-v5-source-pointer-audit.mjs'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const sourceBytes = await readFile(path.join(repositoryRoot, B_V5_SOURCE_PATH))
const sourceText = sourceBytes.toString('utf8')
const originalMatrix = JSON.parse(await readFile(path.join(repositoryRoot, 'docs/acceptance/m3-ac62-ac64-status-matrix.json'), 'utf8'))

function run(matrix = structuredClone(originalMatrix), bytes = sourceBytes, text = bytes.toString('utf8')) {
  return auditEvidenceMatrix({ sourceBytes: bytes, sourceText: text, matrix })
}

test('all 270 D source pointers resolve to matching B v5 records', () => {
  const report = run()
  assert.equal(report.source.actualSha256, EXPECTED_B_V5_SHA256)
  assert.equal(report.summary.allPointersMatched, true)
  assert.equal(report.summary.allPointersUnique, true)
  assert.equal(report.summary.allContentsMatched, true)
  assert.equal(report.summary.allSourcePathsMatched, true)
  assert.equal(report.summary.allRowIdsNull, true)
  assert.equal(report.summary.aggregateCountsMatched, true)
  assert.equal(report.summary.authorizationGranted, false)
  assert.equal(report.counts.AC6_2.covered, 34)
  assert.equal(report.counts.AC6_2.uncovered, 89)
  assert.equal(report.counts.AC6_4.anchored, 34)
  assert.equal(report.counts.AC6_4.unknown, 113)
})

test('reports source-pointer, content, graph-structure and trust findings separately', () => {
  const report = run()
  assert.equal(report.rows[0].sourcePointerMatched, true)
  assert.equal(report.rows[0].recordContentMatched, true)
  assert.equal(report.rows[0].graphRelationStructureMatched, 'not-evaluated-by-D')
  assert.equal(report.rows[0].originalRowIdMissing, true)
  assert.equal(report.rows[0].hostProducerTrustedSourceEstablished, false)
})

test('rejects an unexpected archive digest', () => {
  const changedBytes = Buffer.from(`${sourceText} `)
  const report = run(originalMatrix, changedBytes)
  assert.equal(report.source.sourceArchiveShaMatched, false)
})

test('rejects a missing or wrong-AC sourcePointer', () => {
  const missing = structuredClone(originalMatrix)
  missing.records.AC6_2.records[0].sourcePointer = '/missing'
  assert.equal(run(missing).rows[0].sourcePointerMatched, false)

  const wrongAc = structuredClone(originalMatrix)
  wrongAc.records.AC6_2.records[0].sourcePointer = '/acceptance/items[id=AC6.4]/detail/anchoredConsumerPairs[0]'
  assert.equal(run(wrongAc).rows[0].sourcePointerMatched, false)
})

test('flags duplicate pointers and content drift', () => {
  const duplicate = structuredClone(originalMatrix)
  duplicate.records.AC6_2.records[1].sourcePointer = duplicate.records.AC6_2.records[0].sourcePointer
  assert.equal(run(duplicate).summary.allPointersUnique, false)

  const drift = structuredClone(originalMatrix)
  drift.records.AC6_2.records[0].selector = '.forged'
  assert.equal(run(drift).rows[0].recordContentMatched, false)
})

test('keeps arbitrary diagnostic identifiers out of B row identity', () => {
  const forged = structuredClone(originalMatrix)
  forged.records.AC6_2.records[0].rowId = 'caller-invented-id'
  const report = run(forged)
  assert.equal(report.rows[0].rowId, 'caller-invented-id')
  assert.equal(report.rows[0].originalRowIdMissing, false)
  assert.equal(report.summary.allRowIdsNull, false)
})

test('reports malformed source JSON and leaves source digest mismatch visible', () => {
  const broken = Buffer.from('{bad json')
  const report = run(originalMatrix, broken)
  assert.equal(report.summary.sourceParseSucceeded, false)
  assert.notEqual(report.source.parseError, null)
})

