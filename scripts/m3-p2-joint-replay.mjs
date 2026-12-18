import { createHash } from 'node:crypto'
import { unlink, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { runSourcePointerAudit } from './acceptance/m3-b-v5-source-pointer-audit.mjs'
import { replayFrozenBv5EvidenceFiles } from '../src/core/b-v5-evidence-replay.ts'

const root = process.cwd()
const outputPath = resolve(root, 'docs/acceptance/m3-p2-joint-replay-result.json')
await unlink(outputPath).catch(() => {})
const d = await runSourcePointerAudit(root)
const c = await replayFrozenBv5EvidenceFiles({
  artifactPath: resolve(root, 'docs/acceptance/2026-10-30/acp6-b11-static-owner/b11-v5-final34d2.json'),
  matrixPath: resolve(root, 'docs/acceptance/m3-ac62-ac64-status-matrix.json'),
})
const matrix = JSON.parse(await readFile(resolve(root, 'docs/acceptance/m3-ac62-ac64-status-matrix.json'), 'utf8'))
const dRows = new Map(d.rows.map(row => [`${row.ac}:${row.sourcePointer}`, row]))
const cRows = new Map(c.records.map(row => [`${row.ac}:${row.sourcePointer}`, row]))
const keys = [...dRows.keys()].sort()
const errors = []
const requiredD = ['sourceArchiveShaMatched','sourceParseSucceeded','allPointersMatched','allPointersUnique','allContentsMatched','allSourcePathsMatched','allRowIdsNull','aggregateCountsMatched']
for (const name of requiredD) if (d.summary[name] !== true) errors.push(`d-summary-failed:${name}`)
if (d.summary.authorizationGranted !== false) errors.push('d-authorization-must-remain-false')
if (c.status !== 'matched') errors.push(...c.errors, 'c-replay-rejected')
if (keys.length !== 270 || keys.length !== cRows.size) errors.push('joint-key-count-mismatch')
const matrixRows = [...(matrix.records?.AC6_2?.records ?? []), ...(matrix.records?.AC6_4?.records ?? [])]
const matrixByKey = new Map(matrixRows.map(row => [`${row.ac ?? (row.sourcePointer.includes('AC6.2') ? 'AC6.2' : 'AC6.4')}:${row.sourcePointer}`, row]))
for (const key of keys) {
  const dr = dRows.get(key), cr = cRows.get(key), mr = matrixByKey.get(key)
  if (!dr || !cr || !mr || dr.rowId !== null || cr.originalRowId !== null || !dr.sourcePointerMatched || !dr.recordContentMatched || cr.recordContentStatus !== 'matched') errors.push(`joint-mismatch:${key}`)
}
if (errors.length) { console.error(JSON.stringify({ status: 'rejected', errors: [...new Set(errors)] }, null, 2)); process.exitCode = 1 } else {
 const records = c.records.map(cr => ({ ...cr, dAudit: dRows.get(`${cr.ac}:${cr.sourcePointer}`), display: matrixByKey.get(`${cr.ac}:${cr.sourcePointer}`) }))
 const output = { schemaVersion:'m3-p2-joint-replay/v1', replayStatus:'matched', jointVerification:{status:'matched',key:'ac+sourcePointer',recordCount:270,dAuditStatus:'matched',cReplayStatus:'matched'}, artifactSha256:c.artifactSha256, matrixSha256:c.matrixSha256, sourceDigestStatus:'unavailable', hostProvenanceStatus:'not-established', producerProvenanceStatus:'not-established', graphEvidenceStatus:'content-only', records }
 const bytes=Buffer.from(JSON.stringify(output,null,2)+'\n'); await writeFile(outputPath,bytes); console.log(JSON.stringify({status:'matched',records:270,sha256:createHash('sha256').update(bytes).digest('hex')}))
}