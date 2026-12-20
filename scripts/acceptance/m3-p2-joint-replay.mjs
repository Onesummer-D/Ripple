import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { replayFrozenBv5EvidenceFiles } from '../../dist/core/b-v5-evidence-replay.js'

const result = await replayFrozenBv5EvidenceFiles({
  artifactPath: resolve(process.cwd(), 'docs/acceptance/2026-10-30/acp6-b11-static-owner/b11-v5-final34d2.json'),
  matrixPath: resolve(process.cwd(), 'docs/acceptance/m3-ac62-ac64-status-matrix.json'),
})
if (result.status !== 'matched') {
  console.error(JSON.stringify({ status: 'rejected', errors: result.errors }, null, 2))
  process.exitCode = 1
} else {
  const output = {
    schemaVersion: 'm3-p2-joint-replay/v1',
    replayStatus: 'matched',
    records: result.records,
    summary: result.summary,
    artifactSha256: result.artifactSha256,
    matrixSha256: result.matrixSha256,
    sourceDigestStatus: 'unavailable',
    hostProvenanceStatus: 'not-established',
    producerProvenanceStatus: 'not-established',
    graphEvidenceStatus: 'content-only',
  }
  const target = resolve(process.cwd(), 'm3-p2-joint-replay-result.json')
  const bytes = Buffer.from(JSON.stringify(output, null, 2) + '\n', 'utf8')
  await writeFile(target, bytes)
  console.log(JSON.stringify({ status: 'matched', records: result.records.length, output: target, sha256: createHash('sha256').update(bytes).digest('hex') }))
}