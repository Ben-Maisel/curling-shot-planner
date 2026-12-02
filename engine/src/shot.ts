/**
 * A shot is what the thrower controls: speed, line and turn. It is the
 * optimizer's search space.
 */
import { RELEASE_Y } from './sheet.ts'
import type { Stone, Team } from './stone.ts'
import { vec } from './vec.ts'

/**
 * Turn direction, viewed from above. A clockwise stone curls to the thrower's
 * right (+x); counter-clockwise curls left. For a right-handed thrower,
 * clockwise is the in-turn and counter-clockwise the out-turn.
 */
export type Turn = 'cw' | 'ccw'

/** Typical delivered rotation rate: roughly 2–4 full turns over the trip. */
export const DEFAULT_SPIN_RATE = 1.5 // rad/s

export interface Shot {
  /** Speed at the near hog line (m/s). Draws are roughly 2–2.4, takeouts 2.5–4. */
  readonly speed: number
  /** Aim angle (rad) from the center line; positive aims toward +x. */
  readonly angle: number
  readonly turn: Turn
  /** Rotation rate magnitude (rad/s). Defaults to DEFAULT_SPIN_RATE. */
  readonly spinRate?: number
}

/** The moving stone at the instant it crosses the near hog line. */
export const stoneFromShot = (shot: Shot, id: string, team: Team): Stone => {
  const spin = shot.spinRate ?? DEFAULT_SPIN_RATE
  return {
    id,
    team,
    pos: vec(0, RELEASE_Y),
    vel: vec(shot.speed * Math.sin(shot.angle), shot.speed * Math.cos(shot.angle)),
    omega: shot.turn === 'ccw' ? spin : -spin,
  }
}
