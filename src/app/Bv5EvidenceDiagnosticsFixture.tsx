import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Bv5EvidenceDiagnostics } from './Bv5EvidenceDiagnostics'

const root = document.getElementById('root')
if (!root) throw new Error('B v5 diagnostic fixture root is missing')

createRoot(root).render(<StrictMode><Bv5EvidenceDiagnostics sourceId="b-v5-d-matrix-preview" archiveVerification="preview" /></StrictMode>)
