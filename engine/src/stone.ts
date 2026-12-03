/**
 * Curling stone model.
 *
 * WCF rules (R2): max circumference 0.914 m (36 in), mass 17.24–19.96 kg (38–44 lb).
 * We use the max circumference and a typical championship mass; calibration
 * (Phase 3) may adjust these.
 */
import { vec, type Vec2 } from './vec.ts'

export const STONE_RADIUS = 0.914 / (2 * Math.PI) // ≈ 0.1455 m
export const STONE_MASS = 19.0 // kg

export type Team = 'red' | 'yellow'
export const TEAMS: readonly Team[] = ['red', 'yellow']
export const STONES_PER_TEAM = 8

export const otherTeam = (team: Team): Team => (team === 'red' ? 'yellow' : 'red')

export interface Stone {
  /** Stable identifier, unique within a game state. */
  readonly id: string
  readonly team: Team
  /** Center position (m). */
  readonly pos: Vec2
  /** Velocity (m/s). */
  readonly vel: Vec2
  /** Angular velocity (rad/s). Positive = counter-clockwise viewed from above. */
  readonly omega: number
}

/** A stone at rest. */
export const restingStone = (id: string, team: Team, pos: Vec2): Stone => ({
  id,
  team,
  pos,
  vel: vec(0, 0),
  omega: 0,
})
