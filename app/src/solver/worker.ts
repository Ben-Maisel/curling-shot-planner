/** Runs the optimizer (and forgiveness maps) off the main thread, so the UI stays responsive. */
import { forgivenessMap, optimize } from '@curling/engine'
import type { SolveMessage, SolveRequest } from './protocol.ts'

const post = (m: SolveMessage) => self.postMessage(m)

self.onmessage = (e: MessageEvent<SolveRequest>) => {
  const req = e.data
  const { id } = req
  try {
    if (req.type === 'map') {
      post({ id, type: 'map', map: forgivenessMap(req.problem, req.shot) })
      return
    }
    let last = 0
    const result = optimize(req.problem, {
      ...req.options,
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
