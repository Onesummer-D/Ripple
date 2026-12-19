import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Bv5EvidenceDiagnostics, renderJointReplay } from './Bv5EvidenceDiagnostics'

function Fixture() {
  const [view, setView] = useState(<p role="status">正在核验离线归档…</p>)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetch('/m3-p2-joint-replay-result.json', { cache: 'no-store', signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`)))
      .then(renderJointReplay)
      .then(result => { if (!signal.aborted) setView(result) })
      .catch(error => {
        if (!signal.aborted) setView(<Bv5EvidenceDiagnostics archiveVerification="unavailable"
          errorMessage={`联合结果不可用：${error instanceof Error ? error.message : String(error)}`} />)
      })
    return () => controller.abort()
  }, [])
  return view
}

const root = document.getElementById('root')
if (!root) throw new Error('B v5 diagnostic fixture root is missing')
createRoot(root).render(<StrictMode><Fixture /></StrictMode>)
