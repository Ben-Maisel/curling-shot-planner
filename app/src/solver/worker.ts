/** Runs the optimizer off the main thread, so the UI stays responsive during a search. */
import { optimize } from '@curling/engine'
import type { SolveMessage, SolveRequest } from './protocol.ts'

const post = (m: SolveMessage) => self.postMessage(m)

self.onmessage = (e: MessageEvent<SolveRequest>) => {
  const { id } = e.data
  try {
    let last = 0
    const result = optimize(e.data.problem, {
      ...e.data.options,
      onProgress: (fraction) => {
        const now = Date.now()
        if (now - last < 50 && fraction < 1) return
        last = now
        post({ id, type: 'progress', fraction })
      },
    })
    post({ id, type: 'done', result })
  } catch (err) {
    post({ id, type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
