import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { useApp } from './state/store.ts'
import { warmUpMainThread } from './warmup.ts'

// With ?debug in the URL, the store and engine are reachable from the console as
// window.app and window.engine (plus the renderer as window.render and window.replay); ?nowarmup skips the main-thread warm-up (for measuring it).
const params = new URLSearchParams(window.location.search)
if (params.has('debug')) {
  Object.assign(window, {
    app: useApp,
    engine: await import('@curling/engine'),
    render: {
      ...(await import('./render/drawSheet.ts')),
      ...(await import('./render/viewport.ts')),
    },
    replay: await import('./playback.ts'),
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

if (!params.has('nowarmup')) warmUpMainThread()
