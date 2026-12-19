import { describe, expect, it } from 'vitest'
import jointResult from '../../public/m3-p2-joint-replay-result.json'
import { toJointDataset } from './bv5JointDataset'

type Envelope = typeof jointResult
type Row = Envelope['records'][number]

function clone(): Envelope {
  return structuredClone(jointResult) as Envelope
}

/** 取一条记录并篡改，返回新 envelope */
function tamperRow(mutate: (row: Row) => void): Envelope {
  const envelope = clone()
  mutate(envelope.records[0])
  return envelope
}

describe('bv5JointDataset 保守校验（正式入口）', () => {
  it('正向：真实联合结果通过全部合同校验', () => {
    const result = toJointDataset(jointResult)
    expect(result.verified).toBe(true)
    expect(result.error).toBeUndefined()
    const data = result.data as { records: { AC6_2: { records: unknown[] }, AC6_4: { records: unknown[] } } }
    expect(data.records.AC6_2.records).toHaveLength(123)
    expect(data.records.AC6_4.records).toHaveLength(147)
    expect(data.records.AC6_2.records.every((r) => (r as { rowId: unknown }).rowId === null)).toBe(true)
  })

  it.each([
    ['缺失（undefined）', undefined],
    ['缺失（null）', null],
    ['缺失（数组）', []],
  ])('负例：联合 JSON %s → 拒绝', (_name, value) => {
    const result = toJointDataset(value)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('联合回放结果缺失')
  })

  it('负例：replayStatus=rejected → 拒绝', () => {
    const envelope = clone()
    envelope.replayStatus = 'rejected'
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('未通过')
  })

  it('负例：记录数不是 270 → 拒绝', () => {
    const envelope = clone()
    envelope.records = envelope.records.slice(0, 269)
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('未通过')
  })

  it.each([
    ['artifact 哈希', (e: Envelope) => { e.artifactSha256 = '0'.repeat(64) }],
    ['matrix 哈希', (e: Envelope) => { e.matrixSha256 = '0'.repeat(64) }],
    ['artifact 和 matrix 互换', (e: Envelope) => { [e.matrixSha256, e.artifactSha256] = [e.artifactSha256, e.matrixSha256] }],
    ['仅 matrix 换成非允许值', (e: Envelope) => {
      e.artifactSha256 = 'a93cab1562417d3bda4c93aed8970c32440df1abd02dd2e275f27c76b1e9937e'
      e.matrixSha256 = '0'.repeat(64)
    }],
  ])('负例：冻结输入哈希篡改（%s）→ 拒绝', (_name, mutate) => {
    const envelope = clone()
    mutate(envelope)
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('冻结输入哈希')
  })

  it('正向：legacy CRLF 哈希对属于合同允许值（跨平台 checkout 兼容）', () => {
    const envelope = clone()
    envelope.artifactSha256 = 'a93cab1562417d3bda4c93aed8970c32440df1abd02dd2e275f27c76b1e9937e'
    envelope.matrixSha256 = '6781caedcc93ffb9155b44490b5074d9ff438a12376365cb0e40c0d8d21a182a'
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(true)
  })

  it('负例：AC + sourcePointer 重复 → 拒绝', () => {
    const envelope = clone()
    const first = envelope.records[0]
    const second = envelope.records[1]
    // 身份三处一致地复制为同一 AC+pointer：构成真实重复（而非校验字段错位）
    second.sourcePointer = first.sourcePointer
    second.ac = first.ac
    ;(second.display as { sourcePointer: string }).sourcePointer = first.sourcePointer
    ;(second.dAudit as { sourcePointer: string }).sourcePointer = first.sourcePointer
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('重复身份')
  })

  it('负例：未知 AC → 拒绝', () => {
    const envelope = clone()
    envelope.records[0].ac = 'AC9.9' as Row['ac']
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('重复身份')
  })

  it('负例：display.sourcePointer 与回放身份不符 → 拒绝', () => {
    const result = toJointDataset(tamperRow((row) => {
      ;(row.display as { sourcePointer: string }).sourcePointer = '/tampered/pointer'
    }))
    expect(result.verified).toBe(false)
    expect(result.error).toContain('展示内容与联合回放不一致')
  })

  it('负例：展示内容 originalStatus 与回放不一致 → 拒绝', () => {
    const result = toJointDataset(tamperRow((row) => {
      ;(row.display as { originalStatus: string }).originalStatus =
        row.originalStatus === 'covered' ? 'unknown' : 'covered'
    }))
    expect(result.verified).toBe(false)
    expect(result.error).toContain('展示内容与联合回放不一致')
  })

  it('负例：display.rowId 非 null → 拒绝', () => {
    const result = toJointDataset(tamperRow((row) => {
      ;(row.display as { rowId: number | null }).rowId = 7
    }))
    expect(result.verified).toBe(false)
    expect(result.error).toContain('展示内容与联合回放不一致')
  })

  it.each([
    ['recordContentStatus', (row: Row) => { row.recordContentStatus = 'mismatch' }],
    ['sourcePointerStatus', (row: Row) => { row.sourcePointerStatus = 'mismatch' }],
    ['dAudit.sourcePointer', (row: Row) => { (row.dAudit as { sourcePointer: string }).sourcePointer = '/forged' }],
    ['dAudit.recordContentMatched', (row: Row) => { (row.dAudit as { recordContentMatched: boolean }).recordContentMatched = false }],
    ['dAudit.sourcePointerMatched', (row: Row) => { (row.dAudit as { sourcePointerMatched: boolean }).sourcePointerMatched = false }],
    ['dAudit.rowId', (row: Row) => { (row.dAudit as { rowId: number | null }).rowId = 3 }],
    ['originalRowId', (row: Row) => { row.originalRowId = 3 as unknown as Row['originalRowId'] }],
  ])('负例：D/C 逐条核验状态篡改（%s）→ 拒绝', (_name, mutate) => {
    const result = toJointDataset(tamperRow(mutate))
    expect(result.verified).toBe(false)
    expect(result.error).toContain('逐条核验状态不匹配')
  })

  it.each([
    ['hostProvenanceStatus', 'established'],
    ['producerProvenanceStatus', 'established'],
    ['sourceDigestStatus', 'computed'],
  ])('负例：%s 已建立 → 拒绝（content-only 边界）', (field, value) => {
    const result = toJointDataset(tamperRow((row) => {
      ;(row as unknown as Record<string, unknown>)[field] = value
    }))
    expect(result.verified).toBe(false)
    expect(result.error).toContain('content-only')
  })

  it('负例：记录不是对象 → 拒绝', () => {
    const envelope = clone()
    envelope.records = [null as unknown as Row, ...envelope.records.slice(1)]
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('非法记录')
  })

  it('负例：display 字段缺失 → 拒绝', () => {
    const envelope = clone()
    delete (envelope.records[0] as Partial<Row>).display
    const result = toJointDataset(envelope)
    expect(result.verified).toBe(false)
    expect(result.error).toContain('缺少原始展示字段')
  })
})
