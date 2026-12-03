import type {
  ForgivenessMap,
  OptimizeOptions,
  OptimizeResult,
  Problem,
  Shot,
} from '@curling/engine'

/** Main thread to worker. `id` is echoed in every reply, so replies to abandoned jobs can be ignored. */
export type SolveRequest =
  | {
      readonly id: number
      readonly type: 'optimize'
      readonly problem: Problem
      readonly options: Omit<OptimizeOptions, 'onProgress'>
    }
  | { readonly id: number; readonly type: 'map'; readonly problem: Problem; readonly shot: Shot }

/** Worker to main thread. */
export type SolveMessage = { readonly id: number } & (
  | { readonly type: 'progress'; readonly fraction: number }
  | { readonly type: 'done'; readonly result: OptimizeResult }
  | { readonly type: 'map'; readonly map: ForgivenessMap }
  | { readonly type: 'error'; readonly message: string }
)
