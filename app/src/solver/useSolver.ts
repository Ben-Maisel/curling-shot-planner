/**
 * Runs a shot search in Web Workers: one per turn, in parallel, merged when
 * both finish.
 *
 * The workers are kept between searches: a fresh worker runs the engine
 * unoptimized at first, and the JIT-warmed second search is several times
 * faster. Cancelling terminates them (the only way to stop a synchronous
 * search mid-way); new ones start with the next search. Shortly after the page
 * loads, the workers run a tiny throwaway search so even the first real one is warm.
 */
import {
  drawGoal,
  mergeResults,
  type OptimizeOptions,
  type OptimizeResult,
  type Problem,
  type Turn,
} from '@curling/engine'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SolveMessage, SolveRequest } from './protocol.ts'

export type SolverStatus =
  | { readonly state: 'idle' }
  | { readonly state: 'running'; readonly progress: number }
  | { readonly state: 'done'; readonly result: OptimizeResult; readonly problem: Problem }
  | { readonly state: 'error'; readonly message: string }

const TURNS: readonly Turn[] = ['cw', 'ccw']

const spawn = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

/** A small search that exercises the whole optimizer, to get the JIT going. */
const WARM_UP = {
  id: -1,
  type: 'optimize',
  problem: { state: { stones: [] }, goal: drawGoal(), team: 'red' },
  options: { grid: [6, 9], seeds: 1, maxEvals: 30, robustSamples: 8, probabilitySamples: 16 },
} as const satisfies SolveRequest

export function useSolver() {
  const [status, setStatus] = useState<SolverStatus>({ state: 'idle' })
  const pool = useRef<Worker[] | null>(null)
  const job = useRef(0)

  const terminate = useCallback(() => {
    for (const w of pool.current ?? []) w.terminate()
    pool.current = null
  }, [])

  const cancel = useCallback(() => {
    job.current++
    terminate()
    setStatus({ state: 'idle' })
  }, [terminate])

  const solve = useCallback(
    (problem: Problem, options: Omit<OptimizeOptions, 'onProgress' | 'turns'> = {}) => {
      // A search still running can't be interrupted; replace its workers.
      if (status.state === 'running') terminate()
      const workers = (pool.current ??= TURNS.map(spawn))
      const id = ++job.current
      const started = performance.now()
      const progress = TURNS.map(() => 0)
      const results: (OptimizeResult | null)[] = TURNS.map(() => null)
      setStatus({ state: 'running', progress: 0 })

      const fail = (message: string) => {
        job.current++
        terminate()
        setStatus({ state: 'error', message })
      }

      TURNS.forEach((turn, i) => {
        const w = workers[i]!
        w.onmessage = (e: MessageEvent<SolveMessage>) => {
          const m = e.data
          // Replies to the warm-up or to an earlier search.
          if (m.id !== id || id !== job.current) return
          if (m.type === 'progress') {
            progress[i] = m.fraction
            setStatus({
              state: 'running',
              progress: progress.reduce((a, b) => a + b, 0) / TURNS.length,
            })
          } else if (m.type === 'error') {
            fail(m.message)
          } else if (m.type === 'done') {
            results[i] = m.result
            if (results.every((r) => r !== null)) {
              const merged = mergeResults(results as OptimizeResult[], options.topK)
              setStatus({
                state: 'done',
                problem,
                result: { ...merged, elapsedMs: performance.now() - started },
              })
            }
          }
        }
        w.onerror = (e) => {
          if (id === job.current) fail(e.message || 'The solver crashed.')
        }
        const request: SolveRequest = {
          id,
          type: 'optimize',
          problem,
          options: { ...options, turns: [turn] },
        }
        w.postMessage(request)
      })
    },
    [status.state, terminate],
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      if (pool.current) return
      pool.current = TURNS.map(spawn)
      // Its replies carry id -1 and are ignored.
      for (const [i, w] of pool.current.entries())
        w.postMessage({
          ...WARM_UP,
          options: { ...WARM_UP.options, turns: [TURNS[i]!] },
        } satisfies SolveRequest)
    }, 300)
    return () => {
      clearTimeout(timer)
      terminate()
    }
  }, [terminate])

  return { status, solve, cancel }
}
