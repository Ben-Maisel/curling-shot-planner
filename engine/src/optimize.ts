/**
 * The shot optimizer: finds the speed, aim and turn that best achieve a goal.
 *
 * Search space: hog-line speed v, aim angle θ, turn ∈ {cw, ccw} (spin rate fixed).
 * Each turn is searched separately, in three stages:
 *
 *   1. Grid. A coarse grid over (v, θ). Speeds are spaced by where the stone
 *      would stop (`speedGrid`): densely from the guard zone to the back line,
 *      where a draw's success window is ~1% of speed wide, then coarsely through
 *      takeout weights. Aims are uniform. Shots are simulated with a 20 ms step (positions
 *      within ~1.5 cm of a fine step). The loss landscapes (analysis/GOALS.md) have
 *      one basin per turn for typical goals, so the grid only has to land in it.
 *   2. Local search. Nelder–Mead from the best few well-separated grid points, at
 *      the normal 10 ms step. Distinct local optima become candidate shots.
 *   3. Robust refinement (optional). Real throws miss: speed and aim are off by
 *      random amounts. For each candidate, Nelder–Mead again on the *expected*
 *      loss over a fixed set of release errors, then the success probability is
 *      estimated on a larger set. This moves e.g. a takeout from the edge of its
 *      success band (where a perfect throw still works) to its middle.
 *
 * The release errors are a deterministic low-discrepancy sample of a Gaussian
 * (a Fibonacci lattice mapped through the normal quantile function), the same
 * for every shot: "common random numbers", which make the expected loss a smooth
 * deterministic function that Nelder–Mead can minimize, and make comparisons
 * between candidates much less noisy than independent Monte Carlo.
 *
 * Search coordinates are scaled so that one unit is 1% of a 2 m/s speed (0.02 m/s)
 * and 0.1° of aim: about equally consequential errors for a draw.
 */
import { evaluateShot, type Evaluation, type Goal, type TermResult } from './goals.ts'
import { shotStats, speedToStopAt, weightName } from './measure.ts'
import type { PhysicsParams } from './physics.ts'
import { DEFAULT_SPIN_RATE, type Shot, type Turn } from './shot.ts'
import type { GameState } from './state.ts'
import type { Team } from './stone.ts'
import { LINES } from './sheet.ts'
import { deg } from './units.ts'

export interface Problem {
  readonly state: GameState
  readonly goal: Goal
  /** The throwing team. */
  readonly team: Team
  readonly params?: Partial<PhysicsParams>
  readonly spinRate?: number
}

/** Release error, 1 standard deviation. */
export interface Noise {
  /** Relative speed error (0.01 = 1%). */
  readonly speed: number
  /** Aim error (rad). */
  readonly aim: number
}

/** The "moderate" execution scenario of analysis/sensitivity.py. */
export const DEFAULT_NOISE: Noise = { speed: 0.01, aim: deg(0.1) }

export interface OptimizeOptions {
  readonly turns?: readonly Turn[]
  /** Hog-line speed range (m/s). */
  readonly speedRange?: readonly [number, number]
  /** Aim range (rad). */
  readonly aimRange?: readonly [number, number]
  /** Grid size per turn: speeds × aims. */
  readonly grid?: readonly [number, number]
  /** Local searches per turn. */
  readonly seeds?: number
  /** Nelder–Mead budget per local search. */
  readonly maxEvals?: number
  /** Candidates to return (over all turns). */
  readonly topK?: number
  /** Candidates per turn that get robust refinement (the costly stage). */
  readonly robustPerTurn?: number
  /** Optimize for release error; null for a perfect throw. */
  readonly noise?: Noise | null
  /** Release-error samples per expected-loss evaluation during refinement. */
  readonly robustSamples?: number
  /** Samples for the final success-probability estimate. */
  readonly probabilitySamples?: number
  /** Called with progress in [0, 1]. */
  readonly onProgress?: (fraction: number) => void
}

export interface RobustStats {
  /** Mean loss over the release-error samples. */
  readonly expectedLoss: number
  /** Fraction of the samples whose shot succeeds. */
  readonly successProbability: number
  readonly samples: number
}

export interface Candidate {
  readonly shot: Shot
  /** Loss and success of a perfect throw. */
  readonly loss: number
  readonly success: boolean
  readonly terms: readonly TermResult[]
  /** Present when the search accounted for release error. */
  readonly robust?: RobustStats
  /** The weight in curling terms, e.g. "draw weight", from an empty-sheet throw. */
  readonly weight: string
  /** Hog-to-hog time of this weight on an empty sheet (s), null if it doesn't get there. */
  readonly hogToHog: number | null
}

export interface OptimizeResult {
  /** Best first: by success probability when robust, else by loss. */
  readonly candidates: readonly Candidate[]
  /** Number of simulations run. */
  readonly simulations: number
  readonly elapsedMs: number
}

export const OPTIMIZE_DEFAULTS = {
  turns: ['cw', 'ccw'] as readonly Turn[],
  speedRange: [1.5, 4.0] as const,
  aimRange: [deg(-6), deg(6)] as const,
  grid: [23, 33] as const,
  seeds: 4,
  maxEvals: 50,
  topK: 4,
  robustPerTurn: 2,
  robustSamples: 12,
  probabilitySamples: 64,
}

const SPEED_UNIT = 0.02 // m/s
const AIM_UNIT = deg(0.1)
/** Step for the grid and for robust refinement: positions within ~1.5 cm of the fine step, twice as fast. */
const COARSE_DT = 0.02
/** Local optima closer than this (in search units) are the same shot. */
const SAME_SHOT = 2.5
/** Seeds for local search must be at least this far apart (search units). */
const SEED_SPACING = 6

// --- speed grid ------------------------------------------------------------------

const stopSpeeds = new Map<string, number[]>()

/**
 * Grid speeds spaced by where the stone would stop on an empty sheet. About two
 * thirds of the rows stop evenly between just past the far hog line and just
 * past the back line (every ~0.55 m with 23 rows: 7–8 rows stop in the house);
 * the rest run evenly from back-line weight up to the top speed.
 *
 * Spacing evenly in speed (or v²) instead leaves about one row anywhere in the
 * house, and a draw's success window is only ~1% of speed wide, so the grid
 * could miss every draw and hand the local search a worse starting point.
 * Stop speeds are computed once per set of physics parameters and cached.
 */
export const speedGrid = (
  rows: number,
  {
    params,
    spinRate = DEFAULT_SPIN_RATE,
    speedRange = OPTIMIZE_DEFAULTS.speedRange,
  }: {
    params?: Partial<PhysicsParams>
    spinRate?: number
    speedRange?: readonly [number, number]
  } = {},
): number[] => {
  const inPlay = Math.max(2, Math.round(rows * 0.65))
  const fast = Math.max(1, rows - inPlay)
  const key = JSON.stringify([params ?? {}, spinRate, inPlay])
  let slow = stopSpeeds.get(key)
  if (!slow) {
    const first = LINES.farHogLine + 0.35
    const last = LINES.backLine + 0.15
    slow = Array.from({ length: inPlay }, (_, i) =>
      speedToStopAt(first + ((last - first) * i) / (inPlay - 1), 'cw', { params, spinRate }),
    )
    stopSpeeds.set(key, slow)
  }
  const [vMin, vMax] = speedRange
  const back = slow.at(-1)!
  const out = [
    ...slow,
    ...Array.from({ length: fast }, (_, k) => back + ((vMax - back) * (k + 1)) / fast),
  ]
  return [...new Set(out.map((v) => Math.min(vMax, Math.max(vMin, v))))].sort((a, b) => a - b)
}

// --- release-error samples ---------------------------------------------------

/** Inverse of the standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9). */
export const normalQuantile = (p: number): number => {
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
    2.506628277459239,
  ]
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972,
    -13.28068155288572,
  ]
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734,
    4.374664141464968, 2.938163982698783,
  ]
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
  const tail = (q: number) =>
    (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
    ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1)
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)))
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)))
  const q = p - 0.5
  const r = q * q
  return (
    ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) /
    (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1)
  )
}

/**
 * About `n` (rounded up to a multiple of 4) standard bivariate normal points:
 * a Fibonacci lattice of n/4 points, evenly spread over the unit square and
 * mapped through the normal quantile function, then reflected into all four
 * sign combinations and rescaled. So the sample means and the speed–aim
 * correlation are exactly 0 and each coordinate's mean square is exactly 1,
 * whatever n is.
 */
export const normalLattice = (n: number): readonly (readonly [number, number])[] => {
  const m = Math.max(1, Math.ceil(n / 4))
  const g = (Math.sqrt(5) - 1) / 2
  const base = Array.from({ length: m }, (_, i) => [
    normalQuantile((i + 0.5) / m),
    normalQuantile(((i + 0.5) * g) % 1),
  ])
  const rms = (k: number) => Math.sqrt(base.reduce((s, p) => s + p[k]! ** 2, 0) / m) || 1
  const sa = rms(0)
  const sb = rms(1)
  return base.flatMap(([a, b]) => {
    const x = a! / sa
    const y = b! / sb
    return [
      [x, y],
      [-x, y],
      [x, -y],
      [-x, -y],
    ] as const
  })
}

/** The shots actually delivered when aiming for `shot` with release error `noise`. */
export const perturbed = (shot: Shot, noise: Noise, samples: number): Shot[] =>
  normalLattice(samples).map(([zs, za]) => ({
    ...shot,
    speed: shot.speed * (1 + noise.speed * zs),
    angle: shot.angle + noise.aim * za,
  }))

// --- Nelder–Mead -------------------------------------------------------------

export interface NelderMeadResult {
  readonly x: number[]
  readonly f: number
  readonly evals: number
}

/** Minimizes `f` from `x0` with an initial simplex of size `step` per coordinate. */
export const nelderMead = (
  f: (x: number[]) => number,
  x0: readonly number[],
  step: readonly number[],
  { maxEvals = 100, tolF = 1e-5, tolX = 0.02 } = {},
): NelderMeadResult => {
  const n = x0.length
  let evals = 0
  const fx = (x: number[]) => (evals++, f(x))
  let simplex = [x0.slice(), ...step.map((s, i) => x0.map((v, j) => (j === i ? v + s : v)))].map(
    (x) => ({ x, f: fx(x) }),
  )
  const along = (a: number[], b: number[], t: number) => a.map((v, i) => v + t * (b[i]! - v))

  while (evals < maxEvals) {
    simplex.sort((a, b) => a.f - b.f)
    const best = simplex[0]!
    const worst = simplex[n]!
    const size = Math.max(
      ...simplex.slice(1).map((p) => Math.max(...p.x.map((v, i) => Math.abs(v - best.x[i]!)))),
    )
    if (worst.f - best.f <= tolF && size <= tolX) break
    if (size <= tolX / 10) break

    const centroid = x0.map((_, i) => simplex.slice(0, n).reduce((s, p) => s + p.x[i]!, 0) / n)
    const reflected = along(centroid, worst.x, -1)
    const fr = fx(reflected)
    if (fr < best.f) {
      const expanded = along(centroid, worst.x, -2)
      const fe = fx(expanded)
      simplex[n] = fe < fr ? { x: expanded, f: fe } : { x: reflected, f: fr }
    } else if (fr < simplex[n - 1]!.f) {
      simplex[n] = { x: reflected, f: fr }
    } else {
      const outside = fr < worst.f
      const contracted = along(centroid, outside ? reflected : worst.x, 0.5)
      const fc = fx(contracted)
      if (fc < (outside ? fr : worst.f)) {
        simplex[n] = { x: contracted, f: fc }
      } else {
        // Shrink toward the best point.
        simplex = [best, ...simplex.slice(1).map((p) => ({ x: along(best.x, p.x, 0.5), f: 0 }))]
        for (const p of simplex.slice(1)) p.f = fx(p.x)
      }
    }
  }
  simplex.sort((a, b) => a.f - b.f)
  return { x: simplex[0]!.x, f: simplex[0]!.f, evals }
}

// --- the optimizer -------------------------------------------------------------

interface Local {
  readonly turn: Turn
  /** Search coordinates: [speed / SPEED_UNIT, angle / AIM_UNIT]. */
  readonly z: readonly number[]
  readonly loss: number
}

const dist = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!)

/**
 * Up to `limit` shots, in order of preference, that include the best of each turn:
 * many goals have tied losses (every clean takeout scores 0), and without this
 * the alternatives offered could all be the same turn.
 */
const withEachTurn = <T extends { turn: Turn }>(ranked: readonly T[], limit: number): T[] => {
  const firsts = new Set<T>()
  for (const p of ranked) if (![...firsts].some((q) => q.turn === p.turn)) firsts.add(p)
  const rest = ranked.filter((p) => !firsts.has(p))
  const chosen = new Set([...firsts].slice(0, limit))
  for (const p of rest) {
    if (chosen.size >= limit) break
    chosen.add(p)
  }
  return ranked.filter((p) => chosen.has(p))
}

/** Keeps the first of any group of points closer than `minDist` (same turn), in order. */
const distinct = <T extends Local>(points: readonly T[], minDist: number, limit: number): T[] => {
  const out: T[] = []
  for (const p of points) {
    if (out.length >= limit) break
    if (out.every((q) => q.turn !== p.turn || dist(q.z, p.z) >= minDist)) out.push(p)
  }
  return out
}

export const optimize = (problem: Problem, options: OptimizeOptions = {}): OptimizeResult => {
  const t0 = Date.now()
  const o = { ...OPTIMIZE_DEFAULTS, ...options }
  const noise = options.noise === undefined ? DEFAULT_NOISE : options.noise
  const [vMin, vMax] = o.speedRange
  const [aMin, aMax] = o.aimRange
  const spinRate = problem.spinRate ?? DEFAULT_SPIN_RATE
  let simulations = 0

  const toShot = (z: readonly number[], turn: Turn): Shot => ({
    speed: Math.min(vMax, Math.max(vMin, z[0]! * SPEED_UNIT)),
    angle: Math.min(aMax, Math.max(aMin, z[1]! * AIM_UNIT)),
    turn,
    spinRate,
  })
  const evalShot = (shot: Shot, dt?: number): Evaluation => {
    simulations++
    return evaluateShot(problem.goal, problem.state, shot, problem.team, {
      params: problem.params,
      dt,
    })
  }
  const robustLoss = (shot: Shot, n: number, dt?: number) => {
    const shots = perturbed(shot, noise!, n)
    let sum = 0
    let ok = 0
    for (const s of shots) {
      const e = evalShot(s, dt)
      sum += e.loss
      if (e.success) ok++
    }
    return { expectedLoss: sum / n, successProbability: ok / n, samples: n }
  }

  // Progress: the grid, local searches and robust refinement get fixed shares.
  const shares = noise ? [0.35, 0.25, 0.4] : [0.55, 0.45, 0]
  const report = (stage: number, f: number) =>
    o.onProgress?.(shares.slice(0, stage).reduce((a, b) => a + b, 0) + shares[stage]! * f)

  // 1. Grid.
  const [rows, na] = o.grid
  const speeds = speedGrid(rows, { params: problem.params, spinRate, speedRange: o.speedRange })
  const ns = speeds.length
  const aims = Array.from({ length: na }, (_, j) => aMin + ((aMax - aMin) * j) / (na - 1))
  const gridPoints: Local[] = []
  o.turns.forEach((turn, ti) => {
    speeds.forEach((v, i) => {
      for (const a of aims) {
        const e = evalShot({ speed: v, angle: a, turn, spinRate }, COARSE_DT)
        gridPoints.push({ turn, z: [v / SPEED_UNIT, a / AIM_UNIT], loss: e.loss })
      }
      report(0, (ti * ns + i + 1) / (ns * o.turns.length))
    })
  })

  // 2. Local search from the best well-separated grid points of each turn.
  // Initial simplex: half the grid spacing around each seed (the speed rows are
  // uneven: tight through draw weights, wide through takeout weights).
  const stepAt = (z: readonly number[]) => {
    const v = z[0]! * SPEED_UNIT
    const i = speeds.reduce(
      (best, s, k) => (Math.abs(s - v) < Math.abs(speeds[best]! - v) ? k : best),
      0,
    )
    const gaps = [speeds[i + 1]! - speeds[i]!, speeds[i]! - speeds[i - 1]!].filter(Number.isFinite)
    return [
      Math.max(0.5, (Math.min(...gaps) / SPEED_UNIT) * 0.5),
      ((aims[1]! - aims[0]!) / AIM_UNIT) * 0.5,
    ]
  }
  const sorted = [...gridPoints].sort((a, b) => a.loss - b.loss)
  const seeds = o.turns.flatMap((turn) =>
    distinct(
      sorted.filter((p) => p.turn === turn),
      SEED_SPACING,
      o.seeds,
    ),
  )
  const locals: Local[] = seeds.map((seed, k) => {
    const r = nelderMead((z) => evalShot(toShot(z, seed.turn)).loss, seed.z, stepAt(seed.z), {
      maxEvals: o.maxEvals,
    })
    report(1, (k + 1) / seeds.length)
    const shot = toShot(r.x, seed.turn)
    return { turn: seed.turn, z: [shot.speed / SPEED_UNIT, shot.angle / AIM_UNIT], loss: r.f }
  })
  locals.sort((a, b) => a.loss - b.loss)
  let finalists: Local[] = withEachTurn(distinct(locals, SAME_SHOT, Infinity), o.topK)

  // 3. Robust refinement.
  const robust = new Map<Local, RobustStats>()
  if (noise) {
    finalists = o.turns.flatMap((t) =>
      finalists.filter((c) => c.turn === t).slice(0, o.robustPerTurn),
    )
    const robustStep = [2, 2]
    finalists = finalists.map((c, k) => {
      const r = nelderMead(
        (z) => robustLoss(toShot(z, c.turn), o.robustSamples, COARSE_DT).expectedLoss,
        c.z,
        robustStep,
        { maxEvals: Math.round(o.maxEvals * 0.5), tolX: 0.1 },
      )
      const shot = toShot(r.x, c.turn)
      const refined: Local = {
        turn: c.turn,
        z: [shot.speed / SPEED_UNIT, shot.angle / AIM_UNIT],
        loss: 0,
      }
      robust.set(refined, robustLoss(shot, o.probabilitySamples))
      report(2, (k + 1) / finalists.length)
      return refined
    })
    finalists.sort((a, b) => {
      const ra = robust.get(a)!
      const rb = robust.get(b)!
      return rb.successProbability - ra.successProbability || ra.expectedLoss - rb.expectedLoss
    })
    // Refinement can bring two candidates to the same shot.
    finalists = withEachTurn(distinct(finalists, SAME_SHOT, Infinity), o.topK)
  }

  const candidates = finalists.map((c): Candidate => {
    const shot = toShot(c.z, c.turn)
    const e = evalShot(shot)
    const stats = shotStats({ ...shot, angle: 0 }, { params: problem.params })
    simulations++
    return {
      shot,
      loss: e.loss,
      success: e.success,
      terms: e.terms,
      robust: robust.get(c),
      weight: weightName(stats),
      hogToHog: stats.hogToHog,
    }
  })
  candidates.sort(compareCandidates)
  o.onProgress?.(1)
  return { candidates: worthShowing(candidates), simulations, elapsedMs: Date.now() - t0 }
}

/** Best first: higher success probability, then lower expected loss, then lower loss. */
export const compareCandidates = (a: Candidate, b: Candidate): number =>
  (a.robust && b.robust
    ? b.robust.successProbability - a.robust.successProbability ||
      a.robust.expectedLoss - b.robust.expectedLoss
    : 0) || a.loss - b.loss

/**
 * Drops alternatives that don't work at all (a perfect throw fails and, when
 * robust, no sample succeeds), keeping the best candidate whatever it is.
 */
const worthShowing = (ranked: readonly Candidate[]): Candidate[] =>
  ranked.filter((c, i) => i === 0 || c.success || (c.robust?.successProbability ?? 0) > 0)

/** Merges results of separate searches (e.g. one per turn, run in parallel). */
export const mergeResults = (
  results: readonly OptimizeResult[],
  topK = OPTIMIZE_DEFAULTS.topK,
): OptimizeResult => {
  const all = worthShowing(results.flatMap((r) => r.candidates).sort(compareCandidates))
  const ranked = withEachTurn(
    all.map((c) => ({ turn: c.shot.turn, c })),
    topK,
  ).map((x) => x.c)
  return {
    candidates: ranked,
    simulations: results.reduce((s, r) => s + r.simulations, 0),
    elapsedMs: Math.max(0, ...results.map((r) => r.elapsedMs)),
  }
}
