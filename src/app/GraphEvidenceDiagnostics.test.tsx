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
    expect(proven.getByText('rel-ac62-home-hero-title')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('downgrades incomplete source-proven data and renders invalid data conservatively', () => {
    render(<GraphEvidenceDiagnostics records={[{ id: 'broken-proven', ac: 'AC6.2', kind: 'source-use', from: 'a', to: 'b', classification: 'source-proven', evidenceState: 'complete' }, null]} />)
    expect(screen.getByTestId('graph-evidence-status-broken-proven').textContent).toContain('NOT PROVEN')
    expect(screen.getByTestId('graph-evidence-status-invalid-1').textContent).toContain('NOT PROVEN')
    expect(screen.getByText(/诊断记录结构无效/)).toBeTruthy()
  })

  it.each([1440, 768, 390, 375])('keeps the diagnostic contract for %spx viewport fixtures', viewport => {
    render(<div style={{ width: viewport }}><GraphEvidenceDiagnostics /></div>)
    expect(screen.getByTestId('graph-evidence-diagnostics')).toBeTruthy()
    expect(screen.getByText(/不构成 B v5/)).toBeTruthy()
  })
})
