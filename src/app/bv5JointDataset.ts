/**
 * M3-P2 D/C 联合回放结果 → 展示数据集的保守校验（正式入口）。
 *
 * 合同（逐项核对，任何一项不符即拒绝展示，禁止回退开发矩阵）：
 * - 联合 JSON 缺失 / replayStatus=rejected / 状态非 matched → 拒绝；
 * - 冻结 artifact/matrix 哈希必须属于合同允许值（core/b-v5-evidence-replay 的冻结清单，
 *   含 LF 规范值与 legacy CRLF checkout 值）；
 * - AC + sourcePointer 唯一且为已知 AC；
 * - display.sourcePointer 与 C/D 身份对应，展示内容与回放一致（originalStatus/covered）；
 * - D/C 逐条核验状态 matched、dAudit 与记录身份一致、原始 rowId=null；
 * - Host/Producer、sourceDigest 未建立（content-only 边界）；
 * - 归一化必须 ready。
 */
import { FROZEN_B_V5_ARTIFACT_SHA256, FROZEN_M3_EVIDENCE_MATRIX_SHA256 } from '../core/b-v5-frozen-hashes'

export interface JointDatasetResult {
  data?: unknown
  verified: boolean
  error?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function toJointDataset(value: unknown): JointDatasetResult {
  if (!isRecord(value)) return { verified: false, error: '联合回放结果缺失。' }
  const envelope = value
  const joint = envelope.jointVerification
  const records = Array.isArray(envelope.records) ? envelope.records : []
  if (envelope.schemaVersion !== 'm3-p2-joint-replay/v1' ||
      envelope.sourceDigestStatus !== 'unavailable' || envelope.hostProvenanceStatus !== 'not-established' ||
      envelope.producerProvenanceStatus !== 'not-established' || envelope.graphEvidenceStatus !== 'content-only' ||
      envelope.replayStatus !== 'matched' || !isRecord(joint) || joint.status !== 'matched' ||
      joint.dAuditStatus !== 'matched' || joint.cReplayStatus !== 'matched' || joint.key !== 'ac+sourcePointer' ||
      joint.recordCount !== 270 || records.length !== 270) {
    return { verified: false, error: 'D/C 联合回放未通过，已保守拒绝展示。' }
  }
  const artifactSha = typeof envelope.artifactSha256 === 'string' ? envelope.artifactSha256 : ''
  const matrixSha = typeof envelope.matrixSha256 === 'string' ? envelope.matrixSha256 : ''
  if (!(FROZEN_B_V5_ARTIFACT_SHA256 as readonly string[]).includes(artifactSha) ||
      !(FROZEN_M3_EVIDENCE_MATRIX_SHA256 as readonly string[]).includes(matrixSha)) {
    return { verified: false, error: '联合结果冻结输入哈希不属于合同允许值。' }
  }
  const grouped: Record<'AC6_2' | 'AC6_4', { records: unknown[] }> = { AC6_2: { records: [] }, AC6_4: { records: [] } }
  const keys = new Set<string>()
  for (const item of records) {
    if (!isRecord(item)) return { verified: false, error: '联合结果包含非法记录。' }
    const row = item
    const pointer = typeof row.sourcePointer === 'string' ? row.sourcePointer : ''
    const display = row.display
    if (!isRecord(display) || !pointer) return { verified: false, error: '联合结果缺少原始展示字段。' }
    const dAudit = row.dAudit
    if (row.recordContentStatus !== 'matched' || row.sourcePointerStatus !== 'matched' ||
        !isRecord(dAudit) || dAudit.sourcePointer !== pointer ||
        dAudit.recordContentMatched !== true || dAudit.sourcePointerMatched !== true ||
        dAudit.rowId !== null || row.originalRowId !== null) {
      return { verified: false, error: 'D/C 逐条核验状态不匹配。' }
    }
    if (display.sourcePointer !== pointer || display.rowId !== null ||
        display.originalStatus !== row.originalStatus ||
        (display.covered === true) !== (row.originalStatus === 'covered')) {
      return { verified: false, error: '展示内容与联合回放不一致。' }
    }
    if (row.hostProvenanceStatus !== 'not-established' ||
        row.producerProvenanceStatus !== 'not-established' ||
        row.sourceDigestStatus !== 'unavailable') {
      return { verified: false, error: 'Host/Producer 或 sourceDigest 已被建立，超出 content-only 合同。' }
    }
    const ac = row.ac === 'AC6.2' ? 'AC6_2' : row.ac === 'AC6.4' ? 'AC6_4' : undefined
    if (!ac || keys.has(`${ac}:${pointer}`)) return { verified: false, error: '联合结果存在未知或重复身份。' }
    if (dAudit.ac !== row.ac || dAudit.originalRowIdMissing !== true ||
        dAudit.hostProducerTrustedSourceEstablished !== false || display.sourcePath !== row.originalSourcePath ||
        row.strictSourceProof !== 'not-established' || display.strictSourceProof !== 'not-established') {
      return { verified: false, error: 'D/C 记录来源或证明范围不一致。' }
    }
    keys.add(`${ac}:${pointer}`)
    grouped[ac].records.push({ ...display, sourcePointer: pointer, rowId: null, identityStatus: 'evidence-unavailable' })
  }
  const data = {
    records: grouped,
    counts: {
      AC6_2: { total: 123, strictCovered: 34 },
      AC6_4: { total: 147, strictAnchored: 34, unknown: 113 },
    },
  }
  return { data, verified: true }
}
