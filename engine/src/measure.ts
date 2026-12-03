/**
 * Measurements of a single shot on an empty sheet, in the terms curlers and
 * the literature use: interval times, curl, rotations, where it stops.
 * Used for calibration (analysis/) and later by the optimizer.
 */
import type { PhysicsParams } from './physics.ts'
import { HOUSE_RADIUS, LINES, RELEASE_Y, RING_RADII } from './sheet.ts'
import { STONE_RADIUS } from './stone.ts'
import type { Shot, Turn } from './shot.ts'
import { simulateShot, type Frame, type RemovalReason } from './simulate.ts'

export interface MeasureOptions {
  readonly params?: Partial<PhysicsParams>
  readonly dt?: number
  /** Sampling interval for crossing times and trajectories (s). */
  readonly interval?: number
}

/** A trajectory relative to the release point: x across the sheet, y distance travelled down it. */
export interface Trajectory {
  readonly t: number[]
  readonly x: number[]
  readonly y: number[]
  /** Rotation (rad), positive counter-clockwise. */
  readonly theta: number[]
  /** Time until the stone stopped or left play (s). */
  readonly duration: number
}

export interface ShotStats {
  /** Seconds from the near hog line (release) to the far hog line; null if it never got there. */
  readonly hogToHog: number | null
  /** Seconds from the near hog line to the far tee line; null if it never got there. */
  readonly hogToTee: number | null
  /** Time until it stopped or left play (s). */
  readonly duration: number
  /** Final position in engine coordinates; null if removed. */
  readonly restX: number | null
  readonly restY: number | null
  /** Sideways travel at rest (or at removal) relative to the aim line (m). */
  readonly curl: number
  /** Full turns made. */
  readonly rotations: number
  readonly removed: RemovalReason | null
}

const record = (shot: Shot, o: MeasureOptions) => {
  const r = simulateShot({ stones: [] }, shot, 'red', {
    params: o.params,
    dt: o.dt,
    frameInterval: o.interval ?? 0.02,
  })
  const frames = r.frames!
  const id = r.thrownId
  const track = frames.flatMap((f: Frame) => {
    const s = f.stones.find((x) => x.id === id)
    return s ? [{ t: f.time, x: s.x, y: s.y, angle: s.angle }] : []
  })
  return { result: r, track }
}

/** Samples the path of a shot thrown on an empty sheet. */
export const trajectory = (shot: Shot, o: MeasureOptions = {}): Trajectory => {
  const { result, track } = record(shot, o)
  return {
    t: track.map((p) => p.t),
    x: track.map((p) => p.x),
    y: track.map((p) => p.y - RELEASE_Y),
    theta: track.map((p) => p.angle),
    duration: result.duration,
  }
}

/** Time at which the track first reaches `y`, linearly interpolated; null if never. */
const crossingTime = (track: { t: number; y: number }[], y: number): number | null => {
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1]!
    const b = track[i]!
    if (a.y < y && b.y >= y) return a.t + ((y - a.y) / (b.y - a.y)) * (b.t - a.t)
  }
  return null
}

export const shotStats = (shot: Shot, o: MeasureOptions = {}): ShotStats => {
  const { result, track } = record(shot, o)
  const last = track.at(-1)!
  const rest = result.final.stones[0]
  // Curl is measured from the straight aim line.
  const aimX = (last.y - RELEASE_Y) * Math.tan(shot.angle)
  return {
    hogToHog: crossingTime(track, LINES.farHogLine),
    hogToTee: crossingTime(track, LINES.teeLine),
    duration: result.duration,
    restX: rest ? rest.pos.x : null,
    restY: rest ? rest.pos.y : null,
    curl: last.x - aimX,
    rotations: Math.abs(last.angle) / (2 * Math.PI),
    removed: result.removed[0]?.reason ?? null,
  }
}

/**
 * Hog-line speed at which a shot aimed straight down the center line comes to
 * rest at `targetY` (engine coordinates; 0 = tee line). Bisection on speed.
 */
export const speedToStopAt = (
  targetY: number,
  turn: Turn = 'cw',
  o: MeasureOptions & { spinRate?: number } = {},
): number => {
  const stopsAt = (speed: number): number => {
    const r = simulateShot({ stones: [] }, { speed, angle: 0, turn, spinRate: o.spinRate }, 'red', {
      params: o.params,
      dt: o.dt,
    })
    const s = r.final.stones[0]
    // Removed stones went too far (back line) or not far enough (hog line).
    if (!s) return r.removed[0]?.reason === 'hog' ? -Infinity : Infinity
    return s.pos.y
  }
  let lo = 0.5
  let hi = 6
  for (let i = 0; i < 50 && hi - lo > 1e-6; i++) {
    const mid = (lo + hi) / 2
    if (stopsAt(mid) < targetY) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * A weight in curling terms, from how a throw of that speed plays on an empty
 * sheet. Weights that go through the house are split by hog-to-hog time:
 * takeouts are typically 6.5–12 s (Leung et al. 2026).
 */
export const weightName = (s: ShotStats): string => {
  if (s.removed === 'hog') return "won't clear the hog line"
  if (s.restY === null) {
    const t = s.hogToHog ?? 0
    if (t > 12) return 'back-line weight'
    if (t > 9) return 'control weight'
    if (t > 7.5) return 'normal takeout weight'
    return 'peel weight'
  }
  const y = s.restY
  if (y < -HOUSE_RADIUS - STONE_RADIUS) return 'guard weight'
  if (y < -RING_RADII.fourFoot) return 'top-of-the-house weight'
  if (y <= RING_RADII.fourFoot) return 'button weight'
  return 'back-of-the-house weight'
}
