import { describe, expect, it } from 'vitest'
import {
  add,
  cross,
  distance,
  dot,
  length,
  normalize,
  perp,
  rotate,
  scale,
  sub,
  vec,
  ZERO,
} from './vec.ts'

describe('vec', () => {
  it('does basic arithmetic', () => {
    expect(add(vec(1, 2), vec(3, 4))).toEqual(vec(4, 6))
    expect(sub(vec(1, 2), vec(3, 4))).toEqual(vec(-2, -2))
    expect(scale(vec(1, -2), 3)).toEqual(vec(3, -6))
  })

  it('computes dot, cross, length, distance', () => {
    expect(dot(vec(1, 2), vec(3, 4))).toBe(11)
    expect(cross(vec(1, 0), vec(0, 1))).toBe(1)
    expect(length(vec(3, 4))).toBe(5)
    expect(distance(vec(1, 1), vec(4, 5))).toBe(5)
  })

  it('normalizes, and leaves the zero vector alone', () => {
    const n = normalize(vec(3, 4))
    expect(n.x).toBeCloseTo(0.6)
    expect(n.y).toBeCloseTo(0.8)
    expect(normalize(ZERO)).toEqual(ZERO)
  })

  it('rotates counter-clockwise', () => {
    expect(perp(vec(1, 0))).toEqual(vec(-0, 1))
    const r = rotate(vec(1, 0), Math.PI / 2)
    expect(r.x).toBeCloseTo(0)
    expect(r.y).toBeCloseTo(1)
  })
})
