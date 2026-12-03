/**
 * How forgiving is a shot? The loss and pass/fail of every release on a grid
 * around a chosen shot (same turn), for the app's explainability map.
 */
import { evaluateShot } from './goals.ts'
import type { Problem } from './optimize.ts'
import type { Shot } from './shot.ts'

export interface ForgivenessMap {
  readonly center: Shot
  /** Relative speed offsets of the rows (0.01 = 1% faster). */
  readonly speedOffsets: readonly number[]
  /** Aim offsets of the columns (rad). */
  readonly aimOffsets: readonly number[]
  /** loss[row][col]. */
  readonly loss: readonly (readonly number[])[]
  readonly success: readonly (readonly boolean[])[]
}

export interface ForgivenessOptions {
  /** Half-width of the speed range, relative (default ±5%). */
  readonly speedSpan?: number
  /** Half-width of the aim range (rad, default ±0.6°). */
  readonly aimSpan?: number
  /** Grid points per side (default 25). */
  readonly n?: number
}

export const forgivenessMap = (
  problem: Problem,
  center: Shot,
  { speedSpan = 0.05, aimSpan = (0.6 * Math.PI) / 180, n = 25 }: ForgivenessOptions = {},
): ForgivenessMap => {
  const offsets = (span: number) =>
    Array.from({ length: n }, (_, i) => -span + (2 * span * i) / (n - 1))
  const speedOffsets = offsets(speedSpan)
  const aimOffsets = offsets(aimSpan)
  const loss: number[][] = []
  const success: boolean[][] = []
  for (const ds of speedOffsets) {
    const lr: number[] = []
    const sr: boolean[] = []
    for (const da of aimOffsets) {
      const e = evaluateShot(
        problem.goal,
        problem.state,
        { ...center, speed: center.speed * (1 + ds), angle: center.angle + da },
        problem.team,
        { params: problem.params },
      )
      lr.push(e.loss)
      sr.push(e.success)
    }
    loss.push(lr)
    success.push(sr)
  }
  return { center, speedOffsets, aimOffsets, loss, success }
}
