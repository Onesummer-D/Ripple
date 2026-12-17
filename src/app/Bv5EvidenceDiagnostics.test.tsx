import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import matrix from '../../docs/acceptance/m3-ac62-ac64-status-matrix.json'
import { Bv5EvidenceDiagnostics, normalizeBv5EvidenceDataset } from './Bv5EvidenceDiagnostics'

describe('Bv5EvidenceDiagnostics', () => {
  afterEach(() => cleanup())

  it('normalizes the verified static archive without inventing row identity', () => {
    const result = normalizeBv5EvidenceDataset(matrix)
    expect(result.status).toBe('ready')
    expect(result.dataset?.records['AC6.2']).toHaveLength(123)
    expect(result.dataset?.records['AC6.4']).toHaveLength(147)
    expect(result.dataset?.records['AC6.2'].every(record => record.rowId === null)).toBe(true)
    expect(result.dataset?.records['AC6.4'].every(record => record.rowId === null)).toBe(true)
  })

  it('renders summary, conservative trust boundary, and first source pointer', () => {
    render(<Bv5EvidenceDiagnostics />)
    expect(screen.getByTestId('bv5-evidence-summary')).toHaveTextContent('34/123')
    expect(screen.getByTestId('bv5-evidence-summary')).toHaveTextContent('34/147')
    expect(screen.getByTestId('bv5-evidence-summary')).toHaveTextContent('113')
    expect(screen.getByText(/原始 row ID 未提供/)).toBeTruthy()
    expect(screen.getByText(/SourceGraph 可信证明尚未建立/)).toBeTruthy()
    expect(screen.getByTestId('bv5-evidence-detail')).toHaveTextContent('/acceptance/items[id=AC6.2]')
    expect(screen.getByTestId('bv5-evidence-detail')).toHaveTextContent('未提供')
  })

  it('switches categories and keeps all 270 records browsable', () => {
    render(<Bv5EvidenceDiagnostics />)
    expect(screen.getByTestId('bv5-record-list')).toHaveTextContent('显示 123 / 123 条')
    screen.getByTestId('bv5-tab-AC6.4').click()
    expect(screen.getByTestId('bv5-record-list')).toHaveTextContent('显示 147 / 147 条')
    expect(screen.getAllByTestId('bv5-evidence-row')).toHaveLength(147)
  })

  it('filters by file, token, component and originalStatus', () => {
    render(<Bv5EvidenceDiagnostics />)
    const search = screen.getByTestId('bv5-search')
    const list = () => screen.getByTestId('bv5-record-list')
    fireEvent.change(search, { target: { value: 'footer.css' } })
    expect(list()).toHaveTextContent('footer.css')
    screen.getByTestId('bv5-tab-AC6.4').click()
    fireEvent.change(search, { target: { value: 'Footer' } })
    expect(list()).toHaveTextContent('Footer')
    fireEvent.change(search, { target: { value: 'uncovered' } })
    expect(list()).toHaveTextContent('显示 113 / 147 条')
  })

  it('rejects missing or malformed replay inputs instead of showing a fake empty state', () => {
    expect(normalizeBv5EvidenceDataset(undefined).status).toBe('invalid')
    render(<Bv5EvidenceDiagnostics data={{}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('输入不可用')
    expect(screen.queryByText('暂无记录')).toBeNull()
  })

  it('exposes details through row selection without edit or authorization controls', () => {
    render(<Bv5EvidenceDiagnostics />)
    screen.getAllByTestId('bv5-evidence-row')[1].click()
    const detail = within(screen.getByTestId('bv5-evidence-detail'))
    expect(detail.getByText(/sourcePointer/)).toBeTruthy()
    expect(detail.getByText('SourceGraph 可信证明')).toBeTruthy()
    expect(screen.queryByText(/Apply|授权确认|升级证据/)).toBeNull()
  })
})
