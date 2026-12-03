/**
 * Goals: what the player wants a shot to achieve, as a loss the optimizer can
 * minimize (Phase 5) and a pass/fail test it can count under execution noise.
 *
 * A goal is a weighted list of terms. Each term looks at the position before the
 * shot and the simulated result after it, and returns
 *   - a loss in meters, 0 when the term is fully met, that keeps decreasing as a
 *     shot gets closer to meeting it (so a search can follow it from a miss), and
 *   - `satisfied`, the curler's pass/fail reading of the same term.
 * The goal's loss is the weighted sum; it succeeds when every term is satisfied.
 * Every goal also includes the hog-line rule for the thrown stone.
 *
 * Goals are plain JSON, so they can cross to a Web Worker and live in a URL.
 *
 * Loss shaping. A shot that misses its stone entirely gets no information from
 * where that stone ends up (it didn't move), so terms about a stone fall back to
 * how close the thrown stone came to it (`SimResult.approach`) plus a fixed
 * penalty, ordered so that any contact scores better than any miss.
 */
import { HALF_WIDTH, HOUSE_RADIUS, LINES } from './sheet.ts'
import type { Shot } from './shot.ts'
import { simulateShot, type ShotResult, type SimOptions } from './simulate.ts'
import type { GameState } from './state.ts'
import { STONE_RADIUS, type Stone, type Team } from './stone.ts'
import { distance, length, type Vec2 } from './vec.ts'

/** An axis-aligned box in engine coordinates (m). */
export interface Region {
  readonly xMin: number
  readonly xMax: number
  readonly yMin: number
  readonly yMax: number
}

export type TermSpec =
  /** The thrown stone stops within `tolerance` of `target`. */
  | { readonly kind: 'drawTo'; readonly target: Vec2; readonly tolerance?: number }
  /** The thrown stone stops with its center inside `region`. */
  | { readonly kind: 'inRegion'; readonly region: Region }
  /** Stone `id` ends out of play. */
  | { readonly kind: 'remove'; readonly id: string }
  /** Stone `id` ends within `tolerance` of `target` (raise, tap back, promotion). */
  | {
      readonly kind: 'moveTo'
      readonly id: string
      readonly target: Vec2
      readonly tolerance?: number
    }
  /** Stone `id` stays in play and moves no more than `tolerance`. */
  | { readonly kind: 'keep'; readonly id: string; readonly tolerance?: number }
  /** The thrown stone ends out of play (a peel or a clean takeout). */
  | { readonly kind: 'thrownOut' }
  /** `team` would score at least `points` if the end finished now (points 1 = shot rock). */
  | { readonly kind: 'score'; readonly team: Team; readonly points: number }

export type Term = TermSpec & { readonly weight?: number }

export interface Goal {
  /** Short description for the UI, e.g. "Draw to the button". */
  readonly label?: string
  readonly terms: readonly Term[]
}

export interface TermResult {
  readonly kind: TermSpec['kind'] | 'hog'
  readonly label: string
  readonly weight: number
  /** Unweighted loss (m, or stones for `score`). */
  readonly loss: number
  readonly satisfied: boolean
}

export interface Evaluation {
  /** Σ weight × loss over all terms, including the hog-line rule. */
  readonly loss: number
  /** True when every term is satisfied. */
  readonly success: boolean
  readonly terms: readonly TermResult[]
}

// --- tuning constants ------------------------------------------------------

/** Default "made it" radius for draws and raises: about one stone diameter (1 ft). */
export const DRAW_TOLERANCE = 0.3
/** Default allowed movement for a stone that must stay put. */
export const KEEP_TOLERANCE = 0.1
/** Hit-and-stay / hit-and-roll: where the shooter ends up, judged more loosely. */
export const SHOOTER_TOLERANCE = 0.6
/** Weight of the shooter's final position relative to removing the target. */
export const SHOOTER_WEIGHT = 0.3

/** Added when the stone a term cares about leaves play but shouldn't have. */
export const OUT_PENALTY = 2
/**
 * Added when the thrown stone never touched a stone it had to move. Larger than
 * the worst loss of a stone that was touched but stayed in play (at most the
 * distance to the nearer side line, ≤ 2.23 m), so any contact beats any miss.
 */
export const MISS_PENALTY = 2.5
/** Added when the thrown stone is removed under the hog-line rule. */
export const HOG_PENALTY = 10
/** Weight on distance to a region's center, so the best spot inside is well defined. */
const REGION_CENTER_WEIGHT = 0.1

// --- geometry helpers --------------------------------------------------------

const CONTACT = 2 * STONE_RADIUS

/** Distance a resting stone at `p` would have to move to be out of play (0 if already out). */
export const distanceToOut = (p: Vec2): number =>
  Math.max(
    0,
    Math.min(HALF_WIDTH - STONE_RADIUS - Math.abs(p.x), LINES.backLine + STONE_RADIUS - p.y),
  )

/** Distance from `p` to `r` (0 inside). */
export const distanceToRegion = (p: Vec2, r: Region): number =>
  Math.hypot(Math.max(r.xMin - p.x, 0, p.x - r.xMax), Math.max(r.yMin - p.y, 0, p.y - r.yMax))

const regionCenter = (r: Region): Vec2 => ({ x: (r.xMin + r.xMax) / 2, y: (r.yMin + r.yMax) / 2 })

// --- evaluation --------------------------------------------------------------

/** What a goal term can see about one shot. */
interface Outcome {
  readonly before: ReadonlyMap<string, Stone>
  readonly after: ReadonlyMap<string, Stone>
  readonly removedAt: ReadonlyMap<string, Vec2>
  readonly touched: ReadonlySet<string>
  readonly approach: Readonly<Record<string, number>>
  readonly thrownId: string
  readonly hogged: boolean
}

const outcomeOf = (initial: GameState, result: ShotResult): Outcome => {
  const touched = new Set<string>()
  for (const c of result.collisions) touched.add(c.a).add(c.b)
  return {
    before: new Map(initial.stones.map((s) => [s.id, s])),
    after: new Map(result.final.stones.map((s) => [s.id, s])),
    removedAt: new Map(result.removed.map((r) => [r.id, r.pos])),
    touched,
    approach: result.approach ?? {},
    thrownId: result.thrownId,
    hogged: result.removed.some((r) => r.id === result.thrownId && r.reason === 'hog'),
  }
}

/** How far the thrown stone's edge stayed from stone `id`'s edge (0 if they touched). */
const gap = (o: Outcome, id: string): number => Math.max(0, (o.approach[id] ?? Infinity) - CONTACT)

const needStone = (o: Outcome, id: string): Stone => {
  const s = o.before.get(id)
  if (!s) throw new Error(`goal refers to stone "${id}", which is not on the sheet`)
  return s
}

const fmt = (p: Vec2): string => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`

const evalTerm = (t: TermSpec, o: Outcome): Omit<TermResult, 'weight'> => {
  const thrown = o.after.get(o.thrownId)
  const thrownOut = o.removedAt.get(o.thrownId)

  switch (t.kind) {
    case 'drawTo': {
      const tol = t.tolerance ?? DRAW_TOLERANCE
      const label = `Stop within ${tol.toFixed(2)} m of ${fmt(t.target)}`
      if (!thrown) {
        const at = thrownOut ?? t.target
        return { kind: t.kind, label, loss: OUT_PENALTY + distance(at, t.target), satisfied: false }
      }
      const d = distance(thrown.pos, t.target)
      return { kind: t.kind, label, loss: d, satisfied: d <= tol }
    }

    case 'inRegion': {
      const label = 'Stop in the target area'
      const c = regionCenter(t.region)
      if (!thrown) {
        const at = thrownOut ?? c
        return {
          kind: t.kind,
          label,
          loss: OUT_PENALTY + distanceToRegion(at, t.region),
          satisfied: false,
        }
      }
      const d = distanceToRegion(thrown.pos, t.region)
      return {
        kind: t.kind,
        label,
        loss: d + REGION_CENTER_WEIGHT * distance(thrown.pos, c),
        satisfied: d === 0,
      }
    }

    case 'remove': {
      needStone(o, t.id)
      const label = `Remove ${t.id}`
      if (o.removedAt.has(t.id)) return { kind: t.kind, label, loss: 0, satisfied: true }
      const s = o.after.get(t.id)!
      const loss = o.touched.has(t.id) ? distanceToOut(s.pos) : MISS_PENALTY + gap(o, t.id)
      return { kind: t.kind, label, loss, satisfied: false }
    }

    case 'moveTo': {
      const start = needStone(o, t.id).pos
      const tol = t.tolerance ?? DRAW_TOLERANCE
      const label = `Move ${t.id} within ${tol.toFixed(2)} m of ${fmt(t.target)}`
      const out = o.removedAt.get(t.id)
      if (out)
        return {
          kind: t.kind,
          label,
          loss: OUT_PENALTY + distance(out, t.target),
          satisfied: false,
        }
      const s = o.after.get(t.id)!
      if (!o.touched.has(t.id))
        return {
          kind: t.kind,
          label,
          loss: distance(start, t.target) + 0.5 + gap(o, t.id),
          satisfied: false,
        }
      const d = distance(s.pos, t.target)
      return { kind: t.kind, label, loss: d, satisfied: d <= tol }
    }

    case 'keep': {
      const start = needStone(o, t.id).pos
      const tol = t.tolerance ?? KEEP_TOLERANCE
      const label = `Leave ${t.id} in place`
      const s = o.after.get(t.id)
      if (!s) return { kind: t.kind, label, loss: OUT_PENALTY + 1, satisfied: false }
      const moved = distance(s.pos, start)
      return { kind: t.kind, label, loss: Math.max(0, moved - tol), satisfied: moved <= tol }
    }

    case 'thrownOut': {
      const label = 'Shooter rolls out of play'
      if (!thrown) return { kind: t.kind, label, loss: 0, satisfied: !o.hogged }
      return { kind: t.kind, label, loss: distanceToOut(thrown.pos), satisfied: false }
    }

    case 'score': {
      const label = t.points === 1 ? `${t.team} lies shot` : `${t.team} lies ${t.points}`
      const loss = scoreShortfall([...o.after.values()], t.team, t.points)
      return { kind: t.kind, label, loss, satisfied: loss === 0 }
    }
  }
}

const inHouseDistance = (s: Stone): number | null => {
  const d = length(s.pos)
  return d <= HOUSE_RADIUS + STONE_RADIUS ? d : null
}

/**
 * How far `team` is from scoring at least `points`, in stones, plus a
 * continuous part so near misses rank better:
 *   (stones the team is short of having in the house)
 *   + (opponent stones closer than the team's `points`-th stone)
 *   + 0.5 × how much farther that stone is than the opponent's best, as a
 *     fraction of the house radius (capped at 1).
 * Zero exactly when the team would score at least `points`.
 */
export const scoreShortfall = (stones: readonly Stone[], team: Team, points: number): number => {
  const ours: number[] = []
  const theirs: number[] = []
  for (const s of stones) {
    const d = inHouseDistance(s)
    if (d !== null) (s.team === team ? ours : theirs).push(d)
  }
  ours.sort((a, b) => a - b)
  theirs.sort((a, b) => a - b)
  const missing = Math.max(0, points - ours.length)
  // Distance of our `points`-th stone; just outside the house if we don't have that many.
  const edge = HOUSE_RADIUS + STONE_RADIUS
  const dn = ours[points - 1] ?? edge
  const blockers = theirs.filter((d) => d < dn).length
  if (missing === 0 && blockers === 0) return 0
  const best = theirs[0] ?? edge
  return missing + blockers + 0.5 * Math.min(1, Math.max(0, dn - best) / HOUSE_RADIUS)
}

/** Scores the result of a shot against a goal. `initial` is the position before the throw. */
export const evaluate = (goal: Goal, initial: GameState, result: ShotResult): Evaluation => {
  const o = outcomeOf(initial, result)
  const terms: TermResult[] = goal.terms.map((t) => ({ ...evalTerm(t, o), weight: t.weight ?? 1 }))
  terms.push({
    kind: 'hog',
    label: 'Clear the far hog line',
    weight: 1,
    loss: o.hogged ? HOG_PENALTY : 0,
    satisfied: !o.hogged,
  })
  return {
    loss: terms.reduce((sum, t) => sum + t.weight * t.loss, 0),
    success: terms.every((t) => t.satisfied),
    terms,
  }
}

/** Throws `shot` and scores it: the function the optimizer calls. */
export const evaluateShot = (
  goal: Goal,
  state: GameState,
  shot: Shot,
  team: Team,
  options: Omit<SimOptions, 'thrownId'> = {},
): Evaluation & { readonly result: ShotResult } => {
  const result = simulateShot(state, shot, team, options)
  return { ...evaluate(goal, state, result), result }
}

// --- goal builders ---------------------------------------------------------

/** Guard areas between the far hog line and the house, with the stone wholly outside the house. */
export const GUARD_REGIONS = {
  center: { xMin: -0.45, xMax: 0.45, yMin: -5.5, yMax: -2.2 },
  left: { xMin: -1.8, xMax: -0.6, yMin: -5.5, yMax: -2.2 },
  right: { xMin: 0.6, xMax: 1.8, yMin: -5.5, yMax: -2.2 },
} as const satisfies Record<string, Region>
export type GuardSpot = keyof typeof GUARD_REGIONS

export type ShooterAfterTakeout =
  /** Only the removal counts. */
  | 'any'
  /** Hit and stay: the shooter stops about where the target was. */
  | 'stay'
  /** The shooter rolls out of play too (a peel). */
  | 'out'
  /** Hit and roll: the shooter rolls to this spot. */
  | { readonly rollTo: Vec2 }

export const drawGoal = (target: Vec2 = { x: 0, y: 0 }, tolerance?: number): Goal => ({
  label: target.x === 0 && target.y === 0 ? 'Draw to the button' : 'Draw to a spot',
  terms: [{ kind: 'drawTo', target, tolerance }],
})

export const guardGoal = (where: GuardSpot | Region = 'center'): Goal => ({
  label: typeof where === 'string' ? `${where[0]!.toUpperCase()}${where.slice(1)} guard` : 'Guard',
  terms: [{ kind: 'inRegion', region: typeof where === 'string' ? GUARD_REGIONS[where] : where }],
})

export const takeoutGoal = (
  state: GameState,
  id: string,
  shooter: ShooterAfterTakeout = 'any',
): Goal => {
  const target = state.stones.find((s) => s.id === id)
  if (!target) throw new Error(`no stone "${id}" to take out`)
  const terms: Term[] = [{ kind: 'remove', id }]
  let label = `Take out ${id}`
  if (shooter === 'stay') {
    terms.push({
      kind: 'drawTo',
      target: target.pos,
      tolerance: SHOOTER_TOLERANCE,
      weight: SHOOTER_WEIGHT,
    })
    label = `Hit ${id} and stay`
  } else if (shooter === 'out') {
    terms.push({ kind: 'thrownOut', weight: SHOOTER_WEIGHT })
    label = `Peel ${id}`
  } else if (shooter !== 'any') {
    terms.push({
      kind: 'drawTo',
      target: shooter.rollTo,
      tolerance: SHOOTER_TOLERANCE,
      weight: SHOOTER_WEIGHT,
    })
    label = `Hit ${id} and roll`
  }
  return { label, terms }
}

/** Raise or tap back stone `id` to `target` (the button by default). */
export const raiseGoal = (id: string, target: Vec2 = { x: 0, y: 0 }, tolerance?: number): Goal => ({
  label: `Move ${id} to a spot`,
  terms: [{ kind: 'moveTo', id, target, tolerance }],
})

/** `team` lies at least `points` after the shot (1 = shot rock). */
export const scoreGoal = (team: Team, points = 1): Goal => ({
  label: points === 1 ? 'Lie shot' : `Lie ${points}`,
  terms: [{ kind: 'score', team, points }],
})

/** Adds "leave these stones where they are" to any goal. */
export const protect = (goal: Goal, ids: readonly string[], tolerance?: number): Goal => ({
  ...goal,
  terms: [...goal.terms, ...ids.map((id): Term => ({ kind: 'keep', id, tolerance }))],
})

/** Combines goals by adding their terms; each goal's terms can be scaled by `weight`. */
export const combine = (label: string, ...parts: { goal: Goal; weight?: number }[]): Goal => ({
  label,
  terms: parts.flatMap(({ goal, weight = 1 }) =>
    goal.terms.map((t) => ({ ...t, weight: (t.weight ?? 1) * weight })),
  ),
})
