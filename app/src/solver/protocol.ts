import type { OptimizeOptions, OptimizeResult, Problem } from '@curling/engine'

/** Main thread → worker. */
export interface SolveRequest {
  /** Echoed in every reply, so replies to an abandoned search can be ignored. */
  readonly id: number
  readonly problem: Problem
  readonly options: Omit<OptimizeOptions, 'onProgress'>
}

/** Worker → main thread. */
export type SolveMessage = { readonly id: number } & (
  | { readonly type: 'progress'; readonly fraction: number }
  | { readonly type: 'done'; readonly result: OptimizeResult }
  | { readonly type: 'error'; readonly message: string }
)
