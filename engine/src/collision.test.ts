import { describe, expect, it } from 'vitest'
import { resolveCollision, timeOfImpact, type CollisionBody } from './collision.ts'
import { DEFAULT_PARAMS, withParams } from './physics.ts'
import { STONE_RADIUS } from './stone.ts'

const D = 2 * STONE_RADIUS
const body = (x: number, y: number, vx = 0, vy = 0, w = 0): CollisionBody => ({ x, y, vx, vy, w })

/** Kinetic energy per unit mass, translational + rotational (I = k·m·R²). */
const energy = (b: CollisionBody, k = DEFAULT_PARAMS.inertiaFactor) =>
  0.5 * (b.vx ** 2 + b.vy ** 2) + 0.5 * k * STONE_RADIUS ** 2 * b.w ** 2

describe('timeOfImpact', () => {
  it('finds the exact contact fraction on a head-on approach', () => {
    // a moves 0.2 m toward b, starting 0.1 m short of contact.
    const s = timeOfImpact(0, 0, 0, 0.2, 0, D + 0.1, 0, 0)
    expect(s).toBeCloseTo(0.5)
  })

  it('returns null when the stones miss or separate', () => {
    expect(timeOfImpact(0, 0, 0, 0.2, D + 0.01, 0.1, 0, 0)).toBeNull() // passes beside
    expect(timeOfImpact(0, 0, 0, -0.2, 0, D + 0.1, 0, 0)).toBeNull() // moving away
    expect(timeOfImpact(0, 0, 0, 0.05, 0, D + 0.1, 0, 0)).toBeNull() // falls short this step
  })

  it('returns 0 for touching stones that are approaching', () => {
    expect(timeOfImpact(0, 0, 0, 0.01, 0, D, 0, 0)).toBe(0)
  })
})

describe('resolveCollision', () => {
  it('with e = 1, a head-on hit stops the shooter and sends the target at full speed', () => {
    const a = body(0, 0, 0, 2)
    const b = body(0, D)
    resolveCollision(a, b, withParams({ restitution: 1 }))
    expect(a.vy).toBeCloseTo(0)
    expect(b.vy).toBeCloseTo(2)
  })

  it('with e < 1, the shooter keeps (1 − e)/2 of its speed', () => {
    const a = body(0, 0, 0, 2)
    const b = body(0, D)
    resolveCollision(a, b, DEFAULT_PARAMS)
    expect(a.vy).toBeCloseTo((2 * (1 - DEFAULT_PARAMS.restitution)) / 2)
  })

  it('conserves linear momentum and never adds energy on an oblique hit with spin', () => {
    const a = body(0, 0, 0.3, 2.5, -1.5)
    const b = body(0.12, D * 0.95, 0, 0, 0.4)
    const before = { px: a.vx + b.vx, py: a.vy + b.vy, e: energy(a) + energy(b) }
    const jn = resolveCollision(a, b, DEFAULT_PARAMS)
    expect(jn).toBeGreaterThan(0)
    expect(a.vx + b.vx).toBeCloseTo(before.px, 12)
    expect(a.vy + b.vy).toBeCloseTo(before.py, 12)
    expect(energy(a) + energy(b)).toBeLessThanOrEqual(before.e + 1e-12)
  })

  it('transfers spin through stone-stone friction on a glancing hit', () => {
    const a = body(0, 0, 0, 2)
    const b = body(D * 0.7, D * 0.714, 0, 0) // contact normal about 45°
    resolveCollision(a, b, DEFAULT_PARAMS)
    expect(b.w).not.toBe(0)
  })

  it('does nothing to separating stones', () => {
    const a = body(0, 0, 0, -1)
    const b = body(0, D)
    expect(resolveCollision(a, b, DEFAULT_PARAMS)).toBe(0)
    expect(a.vy).toBe(-1)
  })
})
