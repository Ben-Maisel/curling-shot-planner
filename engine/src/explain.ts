/**
 * How forgiving is a shot? The loss and pass/fail of every release on a grid
 * around a chosen shot (same turn), for the app's explainability map.
 */
import { evaluateShot } from './goals.ts'
import { speedGrid, type Problem } from './optimize.ts'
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

// --- Monte Carlo and brute force, for batch experiments (analysis/experiments.py) ---

/** A small, fast, seedable PRNG (mulberry32): uniform in [0, 1). */
export const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Standard normal draws (Box–Muller) from a uniform generator. */
export const normalSampler = (uniform: () => number): (() => number) => {
  let spare: number | null = null
  return () => {
    if (spare !== null) {
      const s = spare
      spare = null
      return s
    }
    const u = 1 - uniform()
    const v = uniform()
    const r = Math.sqrt(-2 * Math.log(u))
    spare = r * Math.sin(2 * Math.PI * v)
    return r * Math.cos(2 * Math.PI * v)
  }
}

export interface MonteCarloResult {
  readonly n: number
  /** Fraction of throws that achieved the goal. */
  readonly p: number
  readonly meanLoss: number
}

/**
 * Throws `shot` `n` times with independent Gaussian release errors (relative
 * speed error `noise.speed`, aim error `noise.aim` rad; either may be 0) and
 * reports how often the goal is achieved. Unlike the optimizer's lattice, the
 * draws are i.i.d., so this is an unbiased check of its estimates.
 */
export const monteCarlo = (
  problem: Problem,
  shot: Shot,
  noise: { readonly speed: number; readonly aim: number },
  n: number,
  seed = 1,
): MonteCarloResult => {
  const z = normalSampler(mulberry32(seed))
  let ok = 0
  let loss = 0
  for (let i = 0; i < n; i++) {
    const e = evaluateShot(
      problem.goal,
      problem.state,
      { ...shot, speed: shot.speed * (1 + noise.speed * z()), angle: shot.angle + noise.aim * z() },
      problem.team,
      { params: problem.params },
    )
    if (e.success) ok++
    loss += e.loss
  }
  return { n, p: ok / n, meanLoss: loss / n }
}

export interface BruteForceResult {
  readonly best: { readonly shot: Shot; readonly loss: number; readonly success: boolean }
  /** Grid points whose perfect throw achieves the goal. */
  readonly successes: number
  readonly evaluated: number
}

/**
 * Evaluates every shot on a grid (speeds spaced by where they stop, as in the
 * optimizer's grid; aims uniform), for
 * checking the optimizer against exhaustive search.
 */
export const bruteForce = (
  problem: Problem,
  {
    turns = ['cw', 'ccw'] as const,
    speedRange = [1.5, 4.0] as const,
    aimRange = [(-6 * Math.PI) / 180, (6 * Math.PI) / 180] as const,
    grid = [41, 81] as const,
  }: {
    turns?: readonly ('cw' | 'ccw')[]
    speedRange?: readonly [number, number]
    aimRange?: readonly [number, number]
    grid?: readonly [number, number]
  } = {},
): BruteForceResult => {
  const [ns, na] = grid
  const [v0, v1] = speedRange
  const [a0, a1] = aimRange
  let best: BruteForceResult['best'] | null = null
  let successes = 0
  let evaluated = 0
  // Same stop-spaced speeds as the optimizer's grid, at a finer resolution.
  const speeds = speedGrid(ns, { params: problem.params, speedRange: [v0, v1] })
  for (const turn of turns) {
    for (let i = 0; i < speeds.length; i++) {
      const speed = speeds[i]!
      for (let j = 0; j < na; j++) {
        const shot: Shot = { speed, angle: a0 + ((a1 - a0) * j) / (na - 1), turn }
        const e = evaluateShot(problem.goal, problem.state, shot, problem.team, {
          params: problem.params,
        })
        evaluated++
        if (e.success) successes++
        if (!best || e.loss < best.loss) best = { shot, loss: e.loss, success: e.success }
      }
    }
  }
  return { best: best!, successes, evaluated }
}
