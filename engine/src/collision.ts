/**
 * Stone-stone collisions: time of impact within a step, and the impulse response.
 */
import type { PhysicsParams } from './physics.ts'
import { STONE_RADIUS } from './stone.ts'

const CONTACT = 2 * STONE_RADIUS

/**
 * Earliest fraction s ∈ [0, 1] of a step at which two stones moving linearly
 * (positions a, b; displacements da, db over the step) first touch while
 * approaching. Returns null if they don't.
 */
export const timeOfImpact = (
  ax: number,
  ay: number,
  dax: number,
  day: number,
  bx: number,
  by: number,
  dbx: number,
  dby: number,
): number | null => {
  const px = bx - ax
  const py = by - ay
  const qx = dbx - dax
  const qy = dby - day

  const qa = qx * qx + qy * qy
  const qb = 2 * (px * qx + py * qy)
  const qc = px * px + py * py - CONTACT * CONTACT

  // Moving apart (or not relative to each other): no impact.
  if (qb >= 0) return null
  // Already touching or overlapping and approaching: impact now.
  if (qc <= 0) return 0

  const disc = qb * qb - 4 * qa * qc
  if (disc < 0) return null
  const s = (-qb - Math.sqrt(disc)) / (2 * qa)
  return s >= 0 && s <= 1 ? s : null
}

/** Velocity and spin of a stone at the instant of a collision (mutated in place). */
export interface CollisionBody {
  x: number
  y: number
  vx: number
  vy: number
  w: number
}

/**
 * Resolves a collision between two equal-mass stones in contact. Applies a
 * normal impulse with the given restitution, and a tangential (friction)
 * impulse at the contact point, capped by Coulomb friction, which transfers
 * spin. Mutates both bodies. Returns the normal impulse per unit mass (m/s),
 * or 0 if the stones were already separating.
 */
export const resolveCollision = (a: CollisionBody, b: CollisionBody, p: PhysicsParams): number => {
  let nx = b.x - a.x
  let ny = b.y - a.y
  const dist = Math.hypot(nx, ny)
  if (dist === 0) return 0
  nx /= dist
  ny /= dist
  // Tangent = perp(n), counter-clockwise.
  const tx = -ny
  const ty = nx

  const rvx = a.vx - b.vx
  const rvy = a.vy - b.vy
  const vn = rvx * nx + rvy * ny
  if (vn <= 0) return 0

  // Normal impulse per unit mass, split equally between two equal masses.
  const jn = ((1 + p.restitution) * vn) / 2
  a.vx -= jn * nx
  a.vy -= jn * ny
  b.vx += jn * nx
  b.vy += jn * ny

  // Tangential slip velocity at the contact point (a relative to b), including spin:
  // a's contact point is at +R·n, b's at −R·n; ω × r = ω·R·perp(n) for a, −ω·R·perp(n) for b.
  const R = STONE_RADIUS
  const vt = rvx * tx + rvy * ty + R * (a.w + b.w)
  if (vt !== 0) {
    // Impulse per unit mass that would stop the slip: the effective mass along the
    // tangent is 1 / (2/m + 2R²/I), with I = k·m·R², so j_stick = vt / (2 + 2/k).
    const jStick = vt / (2 + 2 / p.inertiaFactor)
    const jMax = p.stoneFriction * jn
    const jt = Math.sign(jStick) * Math.min(Math.abs(jStick), jMax)

    a.vx -= jt * tx
    a.vy -= jt * ty
    b.vx += jt * tx
    b.vy += jt * ty
    // Torque on each stone from its tangential impulse is −jt·m·R; divide by I = k·m·R².
    const dw = jt / (p.inertiaFactor * R)
    a.w -= dw
    b.w -= dw
  }

  return jn
}
