import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useApp } from './state/store.ts'

// With ?debug in the URL, the store is reachable from the console as window.app.
if (new URLSearchParams(window.location.search).has('debug'))
  (window as unknown as { app: typeof useApp }).app = useApp

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
