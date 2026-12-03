/** Computes a forgiveness map for one shot in its own worker (kept for reuse). */
import type { ForgivenessMap, Problem, Shot } from '@curling/engine'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SolveMessage, SolveRequest } from './protocol.ts'

export type MapStatus =
  | { readonly state: 'idle' }
  | { readonly state: 'running'; readonly shot: Shot }
  | { readonly state: 'done'; readonly map: ForgivenessMap }
  | { readonly state: 'error'; readonly message: string }

export function useForgiveness() {
  const [status, setStatus] = useState<MapStatus>({ state: 'idle' })
  const worker = useRef<Worker | null>(null)
  const job = useRef(0)

  const reset = useCallback(() => {
    job.current++
    setStatus({ state: 'idle' })
  }, [])

  const compute = useCallback((problem: Problem, shot: Shot) => {
    const id = ++job.current
    // A map takes about a second; if one is still running, start over with a fresh worker.
    worker.current?.terminate()
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setStatus({ state: 'running', shot })
    w.onmessage = (e: MessageEvent<SolveMessage>) => {
      const m = e.data
      if (m.id !== id || id !== job.current) return
      if (m.type === 'map') setStatus({ state: 'done', map: m.map })
      else if (m.type === 'error') setStatus({ state: 'error', message: m.message })
    }
    w.postMessage({ id, type: 'map', problem, shot } satisfies SolveRequest)
  }, [])

  useEffect(() => () => worker.current?.terminate(), [])

  return { status, compute, reset }
}
