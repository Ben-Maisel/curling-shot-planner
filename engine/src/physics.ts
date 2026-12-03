/**
 * Physical parameters of the ice and stones, and the per-stone motion model.
 *
 * The model is semi-empirical, in the spirit of Jensen & Shegelski (2004): it
 * reproduces the observed behavior of a curling stone (friction that rises as
 * the stone slows, a curl that builds up late in the shot, curl distance
 * nearly independent of rotation rate) without committing to one of the
 * competing microscopic explanations of the curl. The parameters are
 * calibrated in analysis/calibrate.py; see analysis/CALIBRATION.md.
 */

export interface PhysicsParams {
  /** Gravitational acceleration (m/s²). */
  readonly g: number
  /**
   * Coefficient of kinetic friction between stone and pebbled ice at 1 m/s.
   * Friction depends on speed: μ(v) = mu · max(v, frictionFloor)^frictionExponent,
   * the form used by Penner (2001) and Jensen & Shegelski (2004).
   */
  readonly mu: number
  /** Exponent φ of the speed dependence of friction (0 = constant, dry friction). */
  readonly frictionExponent: number
  /** Speed (m/s) below which friction stops rising, so it stays finite at rest. */
  readonly frictionFloor: number
  /**
   * Curl strength k. The sideways acceleration is
   * k · f(ω) / (|v| + curlEps)^curlExponent, perpendicular to the velocity.
   * curlExponent = 0 is a constant sideways force (Jensen & Shegelski's fit);
   * larger values concentrate the curl at the end of the shot.
   */
  readonly curlK: number
  /** Exponent β of the curl's speed dependence. */
  readonly curlExponent: number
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

/**
 * Calibrated parameters (analysis/calibrate.py; see analysis/CALIBRATION.md).
 *
 * Shape (frictionExponent, curlExponent) is fitted to a tracked draw from
 * Jensen & Shegelski (2004). Level (mu, curlK) is fitted to championship ice:
 * a draw to the tee has a ~15 s hog-to-hog time (Beijing 2022) and curls
 * ~1.2 m (Nyberg et al. 2013). Restitution comes from a measured head-on
 * collision (Leung et al. 2026). Values are rounded to the precision their
 * standard errors support.
 */
export const DEFAULT_PARAMS: PhysicsParams = {
  g: 9.81,
  mu: 0.00694, // ± 0.0005
  frictionExponent: -0.124, // ± 0.093
  frictionFloor: 0.05, // assumed
  curlK: 0.00709, // ± 0.0014
  curlExponent: 0.642, // ± 0.14
  curlEps: 0.1, // assumed
  curlOmegaHalf: 0.005, // assumed
  bandRadius: 0.0635, // Jensen & Shegelski 2004: running band diameter ~12.5 cm
  restitution: 0.938, // Leung et al. 2026: (2.66 − 0.09) / 2.74
  stoneFriction: 0.15, // assumed; no measurement found
  inertiaFactor: 0.5, // uniform cylinder; Jensen & Shegelski use I ≈ ½MR²
}

/** Named ice conditions. Championship ice is the default. */
export const ICE_PROFILES = {
  /** Keen arena ice: draw-to-tee hog-to-hog ≈ 15 s. */
  championship: DEFAULT_PARAMS,
  /** Slower pebbled club ice, from Jensen & Shegelski's tracked draw (25.5 m in 24.1 s). */
  club: { ...DEFAULT_PARAMS, mu: 0.00825, curlK: 0.00679 },
} as const satisfies Record<string, PhysicsParams>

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

/** Friction coefficient at a given sliding speed. */
export const frictionAt = (p: PhysicsParams, speed: number): number =>
  p.frictionExponent === 0
    ? p.mu
    : p.mu * Math.pow(Math.max(speed, p.frictionFloor), p.frictionExponent)

/** Sideways (curl) acceleration magnitude at a given speed, for a fully rotating stone. */
export const curlAt = (p: PhysicsParams, speed: number): number =>
  p.curlExponent === 1
    ? p.curlK / (speed + p.curlEps)
    : p.curlK / Math.pow(speed + p.curlEps, p.curlExponent)

/**
 * Advances one free stone (no contacts) by dt under friction, curl and spin decay.
 * Pure: returns the change without mutating the body.
 */
export const freeMotion = (b: Body, p: PhysicsParams, dt: number): StepResult => {
  const speed = Math.hypot(b.vx, b.vy)
  const aFric = frictionAt(p, speed) * p.g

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
  const aCurl = f * curlAt(p, speed)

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

/** Spin after `h` seconds of running-band friction (see `freeMotion`). */
const decaySpin = (w: number, aFric: number, speed: number, bandRadius: number, h: number) => {
  if (w === 0) return 0
  const dw = (aFric * Math.abs(w) * h) / (speed + bandRadius * Math.abs(w))
  return Math.abs(w) <= dw ? 0 : w - Math.sign(w) * dw
}

/**
 * Like `freeMotion`, but second-order accurate (explicit midpoint), for long steps
 * of a stone that is far from every other stone. Only valid while the stone is
 * fast enough not to stop within the step; the simulator falls back to
 * `freeMotion` at normal steps near other stones and at low speed.
 */
export const freeMotionMidpoint = (b: Body, p: PhysicsParams, h: number): StepResult => {
  const acc = (vx: number, vy: number, w: number) => {
    const speed = Math.hypot(vx, vy)
    const aFric = frictionAt(p, speed) * p.g
    const aCurl = (w / (Math.abs(w) + p.curlOmegaHalf)) * curlAt(p, speed)
    const ux = vx / speed
    const uy = vy / speed
    return { ax: -aFric * ux - aCurl * uy, ay: -aFric * uy + aCurl * ux, aFric, speed }
  }
  const a0 = acc(b.vx, b.vy, b.w)
  const vxh = b.vx + 0.5 * a0.ax * h
  const vyh = b.vy + 0.5 * a0.ay * h
  const wh = decaySpin(b.w, a0.aFric, a0.speed, p.bandRadius, 0.5 * h)
  const ah = acc(vxh, vyh, wh)
  return {
    dx: vxh * h,
    dy: vyh * h,
    vx: b.vx + ah.ax * h,
    vy: b.vy + ah.ay * h,
    w: decaySpin(b.w, ah.aFric, ah.speed, p.bandRadius, h),
  }
}
