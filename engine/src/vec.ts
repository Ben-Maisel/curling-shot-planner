/**
 * Minimal immutable 2D vector math.
 *
 * Coordinate convention for the whole engine (see ROADMAP.md):
 *   x = across the sheet (m), y = down the sheet (m), origin at the button.
 */
export interface Vec2 {
  readonly x: number
  readonly y: number
}

export const vec = (x: number, y: number): Vec2 => ({ x, y })

export const ZERO: Vec2 = vec(0, 0)

export const add = (a: Vec2, b: Vec2): Vec2 => vec(a.x + b.x, a.y + b.y)
export const sub = (a: Vec2, b: Vec2): Vec2 => vec(a.x - b.x, a.y - b.y)
export const scale = (a: Vec2, k: number): Vec2 => vec(a.x * k, a.y * k)
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y
/** z-component of the 3D cross product; positive when b is counter-clockwise from a. */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x
export const length = (a: Vec2): number => Math.hypot(a.x, a.y)
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y)

/** Unit vector in the direction of a; returns ZERO for the zero vector. */
export const normalize = (a: Vec2): Vec2 => {
  const len = length(a)
  return len === 0 ? ZERO : scale(a, 1 / len)
}

/** Rotate 90° counter-clockwise. */
export const perp = (a: Vec2): Vec2 => vec(-a.y, a.x)

export const rotate = (a: Vec2, radians: number): Vec2 => {
  const c = Math.cos(radians)
  const s = Math.sin(radians)
  return vec(a.x * c - a.y * s, a.x * s + a.y * c)
}
