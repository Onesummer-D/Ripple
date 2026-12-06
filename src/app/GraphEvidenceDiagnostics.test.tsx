import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { GraphEvidenceDiagnostics } from './GraphEvidenceDiagnostics'

describe('GraphEvidenceDiagnostics', () => {
  afterEach(() => cleanup())

  it('shows fixture provenance, AC6.2/AC6.4 classifications and source anchors without edit controls', () => {
    render(<GraphEvidenceDiagnostics />)
    expect(screen.getByText(/开发 Fixture 仅用于界面预研/)).toBeTruthy()
    expect(screen.getByTestId('graph-evidence-status-fixture-ac62-source-use-proven').textContent).toContain('SOURCE-PROVEN')
    expect(screen.getByTestId('graph-evidence-status-fixture-ac62-source-use-candidate').textContent).toContain('SEMANTIC-CANDIDATE')
    expect(screen.getByTestId('graph-evidence-status-fixture-ac64-consumer-pair-unknown').textContent).toContain('UNKNOWN')
    expect(screen.getByTestId('graph-evidence-status-fixture-ac62-source-use-unproven').textContent).toContain('NOT PROVEN')
    const proven = within(screen.getByTestId('graph-evidence-fixture-ac62-source-use-proven'))
    expect(proven.getByText('src/content/campaign.ts')).toBeTruthy()
    expect(proven.getByText('418')).toBeTruthy()
    expect(proven.getByText('472')).toBeTruthy()
    expect(proven.getByText('rel-ac62-home-hero-title')).toBeTruthy()
    expect(proven.getByText('b-row-001')).toBeTruthy()
    expect(proven.getByText('fixture-projection-rel-ac62-home-hero-title')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('downgrades incomplete source-proven data and renders invalid data conservatively', () => {
    render(<GraphEvidenceDiagnostics records={[{ id: 'broken-proven', ac: 'AC6.2', kind: 'source-use', from: 'a', to: 'b', classification: 'source-proven', evidenceState: 'complete', source: { path: 'a.ts', charOffset: 1, byteOffset: 1, relationId: 'rel-a', evidenceRefs: ['E-A'] } }, null]} />)
    expect(screen.getByTestId('graph-evidence-status-broken-proven').textContent).toContain('NOT PROVEN')
    expect(screen.getByTestId('graph-evidence-status-invalid-1').textContent).toContain('NOT PROVEN')
    expect(screen.getByText(/诊断记录结构无效/)).toBeTruthy()
  })

  it('requires a trusted projection before showing SOURCE-PROVEN', () => {
    render(<GraphEvidenceDiagnostics records={[
      { id: 'untrusted', ac: 'AC6.2', kind: 'source-use', from: 'a', to: 'b', classification: 'source-proven', evidenceState: 'complete', projectionId: 'p-1', projection: { trust: 'untrusted', projectionId: 'p-1', kind: 'fixture-projection' }, source: { path: 'a.ts', charOffset: 1, byteOffset: 2, relationId: 'rel-a', evidenceRefs: ['E-A'] } },
      { id: 'trusted', ac: 'AC6.2', kind: 'source-use', from: 'a', to: 'c', classification: 'source-proven', evidenceState: 'complete', projectionId: 'p-2', projection: { trust: 'trusted', projectionId: 'p-2', kind: 'fixture-projection' }, source: { path: 'a.ts', charOffset: 1, byteOffset: 2, relationId: 'rel-b', evidenceRefs: ['E-B'] } },
    ]} />)
    expect(screen.getByTestId('graph-evidence-status-untrusted').textContent).toContain('NOT PROVEN')
    expect(screen.getByTestId('graph-evidence-status-trusted').textContent).toContain('SOURCE-PROVEN')
  })

  it('renders all six conservative display states and explicit missing fields', () => {
    render(<GraphEvidenceDiagnostics />)
    for (const [id, label] of [
      ['fixture-ac62-source-use-proven', 'SOURCE-PROVEN'],
      ['fixture-runtime-observed', 'RUNTIME-OBSERVED'],
      ['fixture-ac62-source-use-candidate', 'SEMANTIC-CANDIDATE'],
      ['fixture-ac64-consumer-pair-unknown', 'UNKNOWN'],
      ['fixture-ac62-source-use-unproven', 'NOT PROVEN'],
      ['fixture-evidence-unavailable', 'EVIDENCE UNAVAILABLE'],
    ] as const) {
      expect(screen.getByTestId(`graph-evidence-status-${id}`).textContent).toContain(label)
    }
    expect(within(screen.getByTestId('graph-evidence-fixture-runtime-observed')).getAllByText('未提供').length).toBeGreaterThan(0)
  })

  it.each([1440, 768, 390, 375])('keeps the diagnostic contract for %spx viewport fixtures', viewport => {
    render(<div style={{ width: viewport }}><GraphEvidenceDiagnostics /></div>)
    expect(screen.getByTestId('graph-evidence-diagnostics')).toBeTruthy()
    expect(screen.getByText(/不构成 B v5/)).toBeTruthy()
  })
})
