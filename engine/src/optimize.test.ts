import { describe, expect, it } from 'vitest'
import { drawGoal, evaluateShot, takeoutGoal } from './goals.ts'
import {
  mergeResults,
  nelderMead,
  normalLattice,
  normalQuantile,
  optimize,
  perturbed,
} from './optimize.ts'
import type { GameState } from './state.ts'
import { restingStone } from './stone.ts'
import { deg } from './units.ts'
import { vec } from './vec.ts'

const EMPTY: GameState = { stones: [] }
const OPEN_TAKEOUT: GameState = { stones: [restingStone('y1', 'yellow', vec(-0.4, 0.4))] }

describe('release-error samples', () => {
  it('normalQuantile matches known values', () => {
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9)
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5)
    expect(normalQuantile(0.001)).toBeCloseTo(-3.090232, 5)
    expect(normalQuantile(0.2)).toBeCloseTo(-normalQuantile(0.8), 9)
  })

  it('the lattice has mean 0, unit variance and no correlation, for any size', () => {
    for (const n of [12, 13, 64]) {
      const pts = normalLattice(n)
      expect(pts.length).toBe(Math.ceil(n / 4) * 4)
      const mean = (f: (p: readonly [number, number]) => number) =>
        pts.reduce((s, p) => s + f(p), 0) / pts.length
      expect(mean((p) => p[0])).toBeCloseTo(0, 12)
      expect(mean((p) => p[1])).toBeCloseTo(0, 12)
      expect(mean((p) => p[0] ** 2)).toBeCloseTo(1, 12)
      expect(mean((p) => p[1] ** 2)).toBeCloseTo(1, 12)
      expect(mean((p) => p[0] * p[1])).toBeCloseTo(0, 12)
    }
  })

  it('perturbs speed relatively and aim absolutely', () => {
    const shots = perturbed({ speed: 2, angle: 0, turn: 'cw' }, { speed: 0.01, aim: deg(0.1) }, 64)
    const sd = (xs: number[]) => Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / xs.length)
    expect(sd(shots.map((s) => s.speed - 2))).toBeCloseTo(0.02, 10)
    expect(sd(shots.map((s) => s.angle))).toBeCloseTo(deg(0.1), 10)
  })
})

describe('nelderMead', () => {
  it('finds the minimum of a narrow valley', () => {
    const rosen = ([x, y]: number[]) => (1 - x!) ** 2 + 100 * (y! - x! * x!) ** 2
    const r = nelderMead(rosen, [-1, 1], [0.5, 0.5], { maxEvals: 1000, tolF: 1e-12, tolX: 1e-6 })
    expect(r.x[0]).toBeCloseTo(1, 3)
    expect(r.x[1]).toBeCloseTo(1, 3)
  })

  it('respects the evaluation budget', () => {
    let n = 0
    nelderMead((x) => (n++, x[0]! ** 2), [10], [1], { maxEvals: 20 })
    expect(n).toBeLessThanOrEqual(22)
  })
})

describe('optimize', () => {
  it('finds a draw to the button for a perfect throw', () => {
    const r = optimize(
      { state: EMPTY, goal: drawGoal(), team: 'red' },
      { turns: ['cw'], noise: null },
    )
    const best = r.candidates[0]!
    expect(best.success).toBe(true)
    expect(best.loss).toBeLessThan(0.05)
    expect(best.shot.turn).toBe('cw')
    expect(best.shot.angle).toBeLessThan(0) // aims left of the button, curls back right
    expect(best.weight).toBe('button weight')
    expect(best.robust).toBeUndefined()
  })

  it('finds a reliable takeout under release error, and reports its success probability', () => {
    const progress: number[] = []
    const r = optimize(
      { state: OPEN_TAKEOUT, goal: takeoutGoal(OPEN_TAKEOUT, 'y1'), team: 'red' },
      { turns: ['ccw'], probabilitySamples: 32, onProgress: (p) => progress.push(p) },
    )
    const best = r.candidates[0]!
    expect(best.success).toBe(true)
    expect(best.robust!.successProbability).toBeGreaterThanOrEqual(0.9)
    expect(best.robust!.samples).toBe(32)
    expect(progress.at(-1)).toBe(1)
    for (let i = 1; i < progress.length; i++)
      expect(progress[i]).toBeGreaterThanOrEqual(progress[i - 1]!)
  })

  it('the reported loss is the loss of the reported shot', () => {
    const goal = drawGoal(vec(0.5, 0.5))
    const r = optimize({ state: EMPTY, goal, team: 'red' }, { turns: ['ccw'], noise: null })
    const c = r.candidates[0]!
    expect(evaluateShot(goal, EMPTY, c.shot, 'red').loss).toBeCloseTo(c.loss, 12)
  })

  it('merged results include the best shot of each turn, even when tied', () => {
    const problem = {
      state: OPEN_TAKEOUT,
      goal: takeoutGoal(OPEN_TAKEOUT, 'y1'),
      team: 'red' as const,
    }
    const parts = (['cw', 'ccw'] as const).map((t) =>
      optimize(problem, { turns: [t], noise: null }),
    )
    const merged = mergeResults(parts, 2)
    expect(new Set(merged.candidates.map((c) => c.shot.turn))).toEqual(new Set(['cw', 'ccw']))
    expect(merged.simulations).toBe(parts[0]!.simulations + parts[1]!.simulations)
  })
})

describe('forgivenessMap', () => {
  it('maps success around a shot: the center of a good takeout succeeds, far misses fail', async () => {
    const { forgivenessMap } = await import('./explain.ts')
    const problem = {
      state: OPEN_TAKEOUT,
      goal: takeoutGoal(OPEN_TAKEOUT, 'y1'),
      team: 'red' as const,
    }
    const best = optimize(problem, { turns: ['cw'] }).candidates[0]!
    const m = forgivenessMap(problem, best.shot, { n: 9, aimSpan: deg(3) })
    expect(m.success).toHaveLength(9)
    expect(m.success[4]![4]).toBe(true)
    expect(m.success.some((row) => row.some((ok) => !ok))).toBe(true)
    expect(m.speedOffsets[4]).toBeCloseTo(0, 12)
  })
})

describe('monteCarlo and bruteForce', () => {
  it('Monte Carlo is reproducible from its seed and agrees with the lattice estimate', async () => {
    const { monteCarlo } = await import('./explain.ts')
    const problem = { state: EMPTY, goal: drawGoal(), team: 'red' as const }
    const best = optimize(problem, { turns: ['cw'] }).candidates[0]!
    const a = monteCarlo(problem, best.shot, { speed: 0.01, aim: deg(0.1) }, 300, 5)
    const b = monteCarlo(problem, best.shot, { speed: 0.01, aim: deg(0.1) }, 300, 5)
    expect(a).toEqual(b)
    // Binomial s.e. at n = 300 is under 3 points; allow 4 s.e.
    expect(Math.abs(a.p - best.robust!.successProbability)).toBeLessThan(0.12)
    // With no noise every throw is the same perfect throw.
    expect(monteCarlo(problem, best.shot, { speed: 0, aim: 0 }, 5).p).toBe(1)
  })

  it('brute force finds a draw to the button, and the optimizer does at least as well', async () => {
    const { bruteForce } = await import('./explain.ts')
    const problem = { state: EMPTY, goal: drawGoal(), team: 'red' as const }
    const bf = bruteForce(problem, { turns: ['cw'], grid: [21, 41] })
    expect(bf.evaluated).toBe(21 * 41)
    const opt = optimize(problem, { turns: ['cw'], noise: null }).candidates[0]!
    expect(opt.loss).toBeLessThanOrEqual(bf.best.loss + 1e-9)
  })
})

describe('regressions', () => {
  it('finds a draw around a center guard (the grid must resolve draw weights)', () => {
    // A position reported from the app: a red guard short of the house and a yellow
    // in the eight-foot. A plain clockwise draw curls past the guard to the button.
    const state: GameState = {
      stones: [
        restingStone('red-1', 'red', vec(0.25, -2.89)),
        restingStone('yellow-1', 'yellow', vec(-0.6, 0.6)),
      ],
    }
    const r = optimize({ state, goal: drawGoal(), team: 'yellow' }, { noise: null })
    expect(r.candidates[0]!.success).toBe(true)
    expect(r.candidates[0]!.loss).toBeLessThan(0.05)
  })

  it('grid speeds cover the house densely', async () => {
    const { speedGrid } = await import('./optimize.ts')
    const { shotStats } = await import('./measure.ts')
    const speeds = speedGrid(23)
    const inHouse = speeds.filter((v) => {
      const y = shotStats({ speed: v, angle: 0, turn: 'cw' }).restY
      return y !== null && Math.abs(y) <= 1.83
    })
    expect(inHouse.length).toBeGreaterThanOrEqual(6)
  })
})
