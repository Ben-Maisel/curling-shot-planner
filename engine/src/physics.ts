/**
 * Physical parameters of the ice and stones, and the per-stone motion model.
 *
 * The model is empirical: it reproduces the observed behavior of a curling
 * stone (constant-ish deceleration, a curl that is concentrated at the end of
 * the shot, curl distance nearly independent of rotation rate) without
 * committing to one of the competing microscopic explanations. Phase 3
 * calibrates the parameters against observed shot times and curl distances.
 */

export interface PhysicsParams {
  /** Gravitational acceleration (m/s²). */
  readonly g: number
  /** Coefficient of kinetic friction between stone and pebbled ice. */
  readonly mu: number
  /**
   * Curl strength k (m²/s³). The sideways acceleration is
   * k · f(ω) / (|v| + curlEps), perpendicular to the velocity.
   */
  readonly curlK: number
  /** Speed offset (m/s) that keeps the curl acceleration finite as the stone stops. */
  readonly curlEps: number
  /**
   * Rotation rate (rad/s) at which the curl reaches half strength:
   * f(ω) = ω / (|ω| + curlOmegaHalf). Small, so any real rotation curls almost fully.
   */
  readonly curlOmegaHalf: number
  /** Radius of the running band, the ring of the stone that touches the ice (m). */
  readonly bandRadius: number
  /** Coefficient of restitution for stone-stone collisions. */
  readonly restitution: number
  /** Coefficient of friction between two stones at contact. */
  readonly stoneFriction: number
  /** Moment of inertia as a fraction of m·R² (0.5 for a uniform cylinder). */
  readonly inertiaFactor: number
}

export const DEFAULT_PARAMS: PhysicsParams = {
  g: 9.81,
  mu: 0.0082,
  curlK: 0.009,
  curlEps: 0.1,
  curlOmegaHalf: 0.005,
  bandRadius: 0.0635,
  restitution: 0.85,
  stoneFriction: 0.15,
  inertiaFactor: 0.5,
}

export const withParams = (overrides: Partial<PhysicsParams> = {}): PhysicsParams => ({
  ...DEFAULT_PARAMS,
  ...overrides,
})

/** Mutable per-stone state used inside the simulator. */
export interface Body {
  readonly id: string
  readonly team: 'red' | 'yellow'
  x: number
  y: number
  vx: number
  vy: number
  /** Angular velocity (rad/s), positive counter-clockwise. */
  w: number
  /** Accumulated rotation (rad), for drawing the handle. */
  angle: number
}

export interface StepResult {
  /** Displacement over the step. */
  dx: number
  dy: number
  /** Velocity at the end of the step. */
  vx: number
  vy: number
  /** Angular velocity at the end of the step. */
  w: number
}

/**
 * Advances one free stone (no contacts) by dt under friction, curl and spin decay.
 * Pure: returns the change without mutating the body.
 */
export const freeMotion = (b: Body, p: PhysicsParams, dt: number): StepResult => {
  const speed = Math.hypot(b.vx, b.vy)
  const aFric = p.mu * p.g

  // Spin decay: torque from friction on the running band. While the stone is
  // sliding fast this keeps ω/|v| roughly constant, so rotation stops about
  // when translation does; a stone spinning in place decays at μg/r_band.
  let w = b.w
  if (w !== 0) {
    const dw = (aFric * Math.abs(w) * dt) / (speed + p.bandRadius * Math.abs(w))
    w = Math.abs(w) <= dw ? 0 : w - Math.sign(w) * dw
  }

  if (speed === 0) return { dx: 0, dy: 0, vx: 0, vy: 0, w }

  const ux = b.vx / speed
  const uy = b.vy / speed

  // The stone stops within this step: slide the exact stopping distance.
  if (speed <= aFric * dt) {
    const d = (speed * speed) / (2 * aFric)
    return { dx: ux * d, dy: uy * d, vx: 0, vy: 0, w }
  }

  // Curl acts along perp(u) = (-uy, ux), the counter-clockwise normal. A clockwise
  // stone (ω < 0) therefore curls toward the thrower's right.
  const f = b.w / (Math.abs(b.w) + p.curlOmegaHalf)
  const aCurl = (p.curlK * f) / (speed + p.curlEps)

  const ax = -aFric * ux - aCurl * uy
  const ay = -aFric * uy + aCurl * ux

  return {
    dx: b.vx * dt + 0.5 * ax * dt * dt,
    dy: b.vy * dt + 0.5 * ay * dt * dt,
    vx: b.vx + ax * dt,
    vy: b.vy + ay * dt,
    w,
  }
}
