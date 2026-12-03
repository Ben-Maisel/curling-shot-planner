/**
 * The simulator: advances a game state until every stone is at rest.
 *
 * Each fixed step (default 10 ms; exact impact times keep results within ~2 mm
 * of a 0.5 ms step):
 *   1. Every moving stone's free motion over the step is computed (friction,
 *      curl, spin decay), treated as a straight displacement within the step.
 *   2. Collisions are found by exact time of impact on those displacements.
 *      The step is advanced to the earliest impact, the impulse is applied, and
 *      the search repeats on the rest of the step (so chains of touching stones
 *      and multiple hits in one step resolve in order).
 *   3. Stones that touch a side line or pass entirely beyond the back line are removed.
 * Finally the hog-line rule removes a thrown stone that stopped short without
 * touching another stone.
 */
import { resolveCollision, timeOfImpact } from './collision.ts'
import {
  freeMotion,
  freeMotionMidpoint,
  withParams,
  type Body,
  type PhysicsParams,
} from './physics.ts'
import { HALF_WIDTH, LINES } from './sheet.ts'
import { stoneFromShot, type Shot } from './shot.ts'
import type { GameState } from './state.ts'
import { STONE_RADIUS, type Stone, type Team } from './stone.ts'
import type { Vec2 } from './vec.ts'

export type RemovalReason = 'side' | 'back' | 'hog'

export interface Removal {
  readonly id: string
  readonly reason: RemovalReason
  /** Simulation time (s) at removal. */
  readonly time: number
  /** Where the stone's center was when it was removed. */
  readonly pos: Vec2
}

export interface CollisionEvent {
  readonly time: number
  readonly a: string
  readonly b: string
  /** Normal impulse per unit mass (m/s): the change in each stone's normal velocity. */
  readonly impulse: number
}

/** A snapshot of stone positions, for animation. */
export interface Frame {
  readonly time: number
  readonly stones: readonly FrameStone[]
}

export interface FrameStone {
  readonly id: string
  readonly team: Team
  readonly x: number
  readonly y: number
  readonly angle: number
}

export interface SimOptions {
  readonly params?: Partial<PhysicsParams>
  /** Integration step (s). */
  readonly dt?: number
  /**
   * Longest step (s) for a fast stone far from every other stone, integrated with
   * a second-order method (see `maxStepFor`). Defaults to ADAPTIVE_MAX_STEP when
   * no frames are recorded and to `dt` (fixed steps) when they are; pass `dt` to
   * force fixed steps.
   */
  readonly maxStep?: number
  /** Hard stop (s) in case something never settles. */
  readonly maxTime?: number
  /** Record a frame every this many seconds; omit for no frames (faster). */
  readonly frameInterval?: number
  /** The just-thrown stone, for the hog-line rule. */
  readonly thrownId?: string
}

export interface SimResult {
  /** Stones still in play, at rest (unless `maxTime` was reached). */
  readonly final: GameState
  readonly removed: readonly Removal[]
  readonly collisions: readonly CollisionEvent[]
  /** Time until everything stopped (s). */
  readonly duration: number
  /** Only present when `frameInterval` was given. Includes a frame at t = 0 and at the end. */
  readonly frames?: readonly Frame[]
  /** Final rotation of each stone in play (rad), for drawing. */
  readonly angles: Readonly<Record<string, number>>
  /**
   * Only present when `thrownId` was given: the closest the thrown stone's center
   * came to each other stone's center (m), sampled at the end of every step while
   * both were in play. 2 × STONE_RADIUS or less means they touched. Used by goal
   * losses to say how badly a shot missed.
   */
  readonly approach?: Readonly<Record<string, number>>
}

export const DEFAULT_DT = 0.01
/**
 * Long-step size for isolated fast stones. Final positions agree with a fine
 * fixed step to about the same accuracy as the default 10 ms step, at a
 * fraction of the cost (most of a shot is the slide down an empty sheet).
 */
export const ADAPTIVE_MAX_STEP = 0.1
/** Below this speed (m/s) steps are always `dt`: curl is strongest near the end. */
const LONG_STEP_MIN_SPEED = 0.3
/** Extra clearance (m) required before taking a long step. */
const LONG_STEP_MARGIN = 0.05
const MAX_COLLISIONS_PER_STEP = 64

const toBody = (s: Stone): Body => ({
  id: s.id,
  team: s.team,
  x: s.pos.x,
  y: s.pos.y,
  vx: s.vel.x,
  vy: s.vel.y,
  w: s.omega,
  angle: 0,
})

const isMoving = (b: Body): boolean => b.vx !== 0 || b.vy !== 0 || b.w !== 0

const outReason = (b: Body): RemovalReason | null => {
  if (Math.abs(b.x) + STONE_RADIUS >= HALF_WIDTH) return 'side'
  if (b.y - STONE_RADIUS > LINES.backLine) return 'back'
  return null
}

const snapshot = (time: number, bodies: readonly Body[]): Frame => ({
  time,
  stones: bodies.map((b) => ({ id: b.id, team: b.team, x: b.x, y: b.y, angle: b.angle })),
})

export const simulate = (initial: GameState, options: SimOptions = {}): SimResult => {
  const p = withParams(options.params)
  const dt = options.dt ?? DEFAULT_DT
  const maxTime = options.maxTime ?? 120
  const frameInterval = options.frameInterval
  const maxStep = Math.max(dt, options.maxStep ?? (frameInterval ? dt : ADAPTIVE_MAX_STEP))

  let bodies = initial.stones.map(toBody)
  const removed: Removal[] = []
  const collisions: CollisionEvent[] = []
  const touched = new Set<string>()
  const frames: Frame[] | undefined = frameInterval ? [snapshot(0, bodies)] : undefined
  let nextFrame = frameInterval ?? Infinity
  const thrownId = options.thrownId
  const approach: Record<string, number> | undefined = thrownId ? {} : undefined
  const trackApproach = (): void => {
    const t = bodies.find((b) => b.id === thrownId)
    if (!t || !approach) return
    for (const b of bodies) {
      if (b === t) continue
      const d = Math.hypot(b.x - t.x, b.y - t.y)
      if (!(d >= (approach[b.id] ?? Infinity))) approach[b.id] = d
    }
  }
  trackApproach()

  // Per-step scratch: remaining displacement and the velocity at the start/end of
  // what's left of the step, so velocities at an impact can be interpolated.
  // Allocated once; stones are only ever removed, so the size never grows.
  const cap = bodies.length
  const dx = new Float64Array(cap)
  const dy = new Float64Array(cap)
  const v0x = new Float64Array(cap)
  const v0y = new Float64Array(cap)
  const v1x = new Float64Array(cap)
  const v1y = new Float64Array(cap)

  /**
   * A long step is safe when every moving stone is fast and no pair of stones
   * could close the gap between them within it.
   */
  const longStepOk = (): boolean => {
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!
      if (!isMoving(a)) continue
      const va = Math.hypot(a.vx, a.vy)
      if (va < LONG_STEP_MIN_SPEED) return false
      for (let j = 0; j < bodies.length; j++) {
        if (j === i) continue
        const c = bodies[j]!
        const reach = (va + Math.hypot(c.vx, c.vy)) * maxStep + LONG_STEP_MARGIN
        if (Math.hypot(c.x - a.x, c.y - a.y) - 2 * STONE_RADIUS < reach) return false
      }
    }
    return true
  }

  let time = 0
  while (time < maxTime && bodies.some(isMoving)) {
    const n = bodies.length
    const long = maxStep > dt && longStepOk()
    const h = long ? maxStep : dt
    dx.fill(0, 0, n)
    dy.fill(0, 0, n)
    v1x.fill(0, 0, n)
    v1y.fill(0, 0, n)

    for (let i = 0; i < n; i++) {
      const b = bodies[i]!
      v0x[i] = b.vx
      v0y[i] = b.vy
      if (!isMoving(b)) continue
      const m = long ? freeMotionMidpoint(b, p, h) : freeMotion(b, p, h)
      dx[i] = m.dx
      dy[i] = m.dy
      v1x[i] = m.vx
      v1y[i] = m.vy
      b.angle += 0.5 * (b.w + m.w) * h
      b.w = m.w
    }

    // Collision sweep over the rest of the step.
    let elapsed = 0 // fraction of the step already advanced
    for (let iter = 0; iter < MAX_COLLISIONS_PER_STEP; iter++) {
      let best = Infinity
      let bi = -1
      let bj = -1
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (dx[i] === 0 && dy[i] === 0 && dx[j] === 0 && dy[j] === 0) continue
          const a = bodies[i]!
          const c = bodies[j]!
          const s = timeOfImpact(a.x, a.y, dx[i]!, dy[i]!, c.x, c.y, dx[j]!, dy[j]!)
          if (s !== null && s < best) {
            best = s
            bi = i
            bj = j
          }
        }
      }
      if (bi < 0) break

      // Advance everyone to the impact; scale remaining displacement and interpolate velocity.
      for (let k = 0; k < n; k++) {
        const b = bodies[k]!
        b.x += dx[k]! * best
        b.y += dy[k]! * best
        dx[k]! *= 1 - best
        dy[k]! *= 1 - best
        v0x[k] = v0x[k]! + (v1x[k]! - v0x[k]!) * best
        v0y[k] = v0y[k]! + (v1y[k]! - v0y[k]!) * best
      }
      elapsed += (1 - elapsed) * best
      const remaining = (1 - elapsed) * h

      const a = bodies[bi]!
      const c = bodies[bj]!
      const ca = { x: a.x, y: a.y, vx: v0x[bi]!, vy: v0y[bi]!, w: a.w }
      const cc = { x: c.x, y: c.y, vx: v0x[bj]!, vy: v0y[bj]!, w: c.w }
      const impulse = resolveCollision(ca, cc, p)

      // After the hit, both stones coast at their new velocities for the rest of the step.
      for (const [idx, body, post] of [
        [bi, a, ca],
        [bj, c, cc],
      ] as const) {
        body.w = post.w
        v0x[idx] = v1x[idx] = post.vx
        v0y[idx] = v1y[idx] = post.vy
        dx[idx] = post.vx * remaining
        dy[idx] = post.vy * remaining
      }

      if (impulse > 0) {
        collisions.push({ time: time + elapsed * h, a: a.id, b: c.id, impulse })
        touched.add(a.id)
        touched.add(c.id)
      }
    }

    for (let k = 0; k < n; k++) {
      const b = bodies[k]!
      b.x += dx[k]!
      b.y += dy[k]!
      b.vx = v1x[k]!
      b.vy = v1y[k]!
    }
    time += h
    if (approach) trackApproach()

    // Remove stones that left play.
    if (bodies.some((b) => outReason(b) !== null)) {
      bodies = bodies.filter((b) => {
        const reason = outReason(b)
        if (reason) removed.push({ id: b.id, reason, time, pos: { x: b.x, y: b.y } })
        return reason === null
      })
    }

    if (frames && time >= nextFrame) {
      frames.push(snapshot(time, bodies))
      nextFrame += frameInterval!
    }
  }

  // Hog-line rule: a thrown stone must come to rest entirely past the far hog
  // line unless it struck another stone.
  if (thrownId && !touched.has(thrownId)) {
    const t = bodies.find((b) => b.id === thrownId)
    if (t && t.y - STONE_RADIUS < LINES.farHogLine) {
      bodies = bodies.filter((b) => b !== t)
      removed.push({ id: t.id, reason: 'hog', time, pos: { x: t.x, y: t.y } })
    }
  }

  if (frames && frames.at(-1)?.time !== time) frames.push(snapshot(time, bodies))

  const angles: Record<string, number> = {}
  for (const b of bodies) angles[b.id] = b.angle

  return {
    final: {
      stones: bodies.map((b) => ({
        id: b.id,
        team: b.team,
        pos: { x: b.x, y: b.y },
        // Zero unless maxTime cut the simulation short.
        vel: { x: b.vx, y: b.vy },
        omega: b.w,
      })),
    },
    removed,
    collisions,
    duration: time,
    frames,
    angles,
    approach,
  }
}

export interface ShotResult extends SimResult {
  readonly thrownId: string
}

/** Throws `shot` for `team` into `state` and simulates until everything stops. */
export const simulateShot = (
  state: GameState,
  shot: Shot,
  team: Team,
  options: Omit<SimOptions, 'thrownId'> & { thrownId?: string } = {},
): ShotResult => {
  const thrownId = options.thrownId ?? nextStoneId(state, team)
  const thrown = stoneFromShot(shot, thrownId, team)
  const result = simulate({ stones: [...state.stones, thrown] }, { ...options, thrownId })
  return { ...result, thrownId }
}

/** A fresh id like "red-3" that isn't used in `state`. */
export const nextStoneId = (state: GameState, team: Team): string => {
  const used = new Set(state.stones.map((s) => s.id))
  for (let i = 1; ; i++) {
    const id = `${team}-${i}`
    if (!used.has(id)) return id
  }
}
