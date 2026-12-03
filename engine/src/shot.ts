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

/**
 * Typical delivered rotation rate. With the calibrated model a draw to the tee
 * then makes ~2.4 turns, within the 1–3 reported by Nyberg et al. (2013) and
 * close to the 2.7 in Jensen & Shegelski's (2004) tracked draw.
 */
export const DEFAULT_SPIN_RATE = 1.0 // rad/s

export interface Shot {
  /**
   * Speed at the near hog line (m/s). On the default (championship) ice a draw to
   * the tee is ≈ 1.95 m/s and takeouts (6.5–12 s hog-to-hog) are ≈ 2.2–3.6 m/s.
   */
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
