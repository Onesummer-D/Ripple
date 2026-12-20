import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import matrix from '../../docs/acceptance/m3-ac62-ac64-status-matrix.json'
import { Bv5EvidenceDiagnostics, normalizeBv5EvidenceDataset } from './Bv5EvidenceDiagnostics'

describe('Bv5EvidenceDiagnostics', () => {
  afterEach(() => cleanup())

  const expectText = (element: HTMLElement, text: string) => {
    expect(element.textContent).toContain(text)
  }

  it('normalizes the verified static archive without inventing row identity', () => {
    const result = normalizeBv5EvidenceDataset(matrix)
    expect(result.status).toBe('ready')
    expect(result.dataset?.records['AC6.2']).toHaveLength(123)
    expect(result.dataset?.records['AC6.4']).toHaveLength(147)
    expect(result.dataset?.records['AC6.2'].every(record => record.rowId === null)).toBe(true)
    expect(result.dataset?.records['AC6.4'].every(record => record.rowId === null)).toBe(true)
  })

  it('renders summary, conservative trust boundary, and first source pointer', () => {
    render(<Bv5EvidenceDiagnostics data={matrix} />)
    expect(screen.getByTestId('bv5-evidence-diagnostics').getAttribute('data-archive-verification')).toBe('preview')
    expectText(screen.getByTestId('bv5-evidence-summary'), '34/123')
    expectText(screen.getByTestId('bv5-evidence-summary'), '34/147')
    expectText(screen.getByTestId('bv5-evidence-summary'), '113')
    expect(screen.getByText(/原始 row ID 未提供/)).toBeTruthy()
    expect(screen.getByText('SourceGraph 可信证明', { exact: true })).toBeTruthy()
    expect(screen.getByText('尚未建立', { exact: true })).toBeTruthy()
    expectText(screen.getByTestId('bv5-evidence-detail'), '/acceptance/items[id=AC6.2]')
    expectText(screen.getByTestId('bv5-evidence-detail'), '未提供')
  })

  it('does not trust caller-supplied matched before the joint receipt contract exists', () => {
    render(<Bv5EvidenceDiagnostics data={matrix} archiveVerification="matched" />)
    expect(screen.queryByText('离线归档核验通过')).toBeNull()
    expect(screen.getByText(/尚未接入联合回放结果/)).toBeTruthy()
    expect(screen.getByTestId('bv5-evidence-diagnostics').getAttribute('data-archive-verification')).toBe('preview')
  })

  it('rejects duplicate source pointers', () => {
    const duplicate = structuredClone(matrix) as { records: { AC6_2: { records: Array<Record<string, unknown>> } } }
    duplicate.records.AC6_2.records[1].sourcePointer = duplicate.records.AC6_2.records[0].sourcePointer
    expect(normalizeBv5EvidenceDataset(duplicate).status).toBe('invalid')
  })

  it('rejects missing pointers and content drift', () => {
    const missing = structuredClone(matrix) as { records: { AC6_2: { records: Array<Record<string, unknown>> } } }
    delete missing.records.AC6_2.records[0].sourcePointer
    expect(normalizeBv5EvidenceDataset(missing).status).toBe('invalid')
    const drifted = structuredClone(matrix) as { records: { AC6_2: { records: Array<Record<string, unknown>> } } }
    drifted.records.AC6_2.records[0].file = 'tampered.css'
    expect(normalizeBv5EvidenceDataset(drifted).status).toBe('ready')
    render(<Bv5EvidenceDiagnostics data={drifted} archiveVerification="matched" />)
    expect(screen.getByTestId('bv5-evidence-diagnostics').getAttribute('data-archive-verification')).toBe('preview')
  })

  it('switches categories and keeps all 270 records browsable', () => {
    render(<Bv5EvidenceDiagnostics data={matrix} />)
    expectText(screen.getByTestId('bv5-record-list'), '显示 123 / 123 条')
    fireEvent.click(screen.getByTestId('bv5-tab-AC6.4'))
    expectText(screen.getByTestId('bv5-record-list'), '显示 147 / 147 条')
    expect(screen.getAllByTestId('bv5-evidence-row')).toHaveLength(147)
  })

  it('filters by file, token, component and originalStatus', () => {
    render(<Bv5EvidenceDiagnostics data={matrix} />)
    const search = screen.getByTestId('bv5-search')
    const list = () => screen.getByTestId('bv5-record-list')
    fireEvent.change(search, { target: { value: 'footer.css' } })
    expectText(list(), 'footer.css')
    fireEvent.click(screen.getByTestId('bv5-tab-AC6.4'))
    fireEvent.change(search, { target: { value: 'Footer' } })
    expectText(list(), 'Footer')
    fireEvent.change(search, { target: { value: 'uncovered' } })
    expectText(list(), '显示 113 / 147 条')
  })

  it('rejects missing or malformed replay inputs instead of showing a fake empty state', () => {
    expect(normalizeBv5EvidenceDataset(undefined).status).toBe('invalid')
    render(<Bv5EvidenceDiagnostics data={{}} />)
    expect(screen.getByText('输入不可用', { exact: true })).toBeTruthy()
    expect(screen.queryByText('暂无记录')).toBeNull()
  })

  it('exposes details through row selection without edit or authorization controls', () => {
    render(<Bv5EvidenceDiagnostics data={matrix} />)
    screen.getAllByTestId('bv5-evidence-row')[1].click()
    const detail = within(screen.getByTestId('bv5-evidence-detail'))
    expect(detail.getByText('sourcePointer', { exact: true })).toBeTruthy()
    expect(detail.getByText('SourceGraph 可信证明')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Apply|授权确认|升级证据/ })).toBeNull()
  })
})
