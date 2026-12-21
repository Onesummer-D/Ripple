import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { GraphEvidenceDiagnostics } from './GraphEvidenceDiagnostics'

const root = document.getElementById('root')
if (!root) throw new Error('M3 graph evidence fixture root is missing')

createRoot(root).render(
  <StrictMode>
    <GraphEvidenceDiagnostics />
  </StrictMode>,
)
