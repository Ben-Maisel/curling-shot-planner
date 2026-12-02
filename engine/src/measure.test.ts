import { describe, expect, it } from 'vitest'
import { shotStats, speedToStopAt, trajectory } from './measure.ts'
import { DEFAULT_PARAMS } from './physics.ts'
import { LINES } from './sheet.ts'
import { deg } from './units.ts'

describe('speedToStopAt', () => {
  it('finds the speed that stops on the tee line', () => {
    const v = speedToStopAt(0)
    const s = shotStats({ speed: v, angle: 0, turn: 'cw' })
    expect(s.restY).toBeCloseTo(0, 2)
  })

  it('needs more speed to reach the back line than the tee', () => {
    expect(speedToStopAt(LINES.backLine)).toBeGreaterThan(speedToStopAt(0))
  })
})

describe('shotStats', () => {
  it('measures interval times in order, and matches constant-friction kinematics', () => {
    const params = { frictionExponent: 0 }
    const v = speedToStopAt(0, 'cw', { params })
    const s = shotStats({ speed: v, angle: 0, turn: 'cw', spinRate: 0 }, { params })
    // Constant deceleration a: time to cover d from speed v is (v − √(v² − 2ad)) / a.
    const a = DEFAULT_PARAMS.mu * DEFAULT_PARAMS.g
    const d = LINES.farHogLine - LINES.nearHogLine
    const expected = (v - Math.sqrt(v * v - 2 * a * d)) / a
    expect(s.hogToHog).toBeCloseTo(expected, 1)
    expect(s.hogToTee!).toBeGreaterThan(s.hogToHog!)
    expect(s.duration).toBeGreaterThanOrEqual(s.hogToTee!)
  })

  it('reports curl relative to the aim line, so aiming does not change it much', () => {
    const v = speedToStopAt(0)
    const straight = shotStats({ speed: v, angle: 0, turn: 'cw' })
    const aimed = shotStats({ speed: v, angle: deg(-2), turn: 'cw' })
    expect(straight.curl).toBeGreaterThan(0.5)
    expect(Math.abs(aimed.curl - straight.curl)).toBeLessThan(0.05)
  })

  it('reports removal', () => {
    expect(shotStats({ speed: 4, angle: 0, turn: 'cw' }).removed).toBe('back')
  })
})

describe('trajectory', () => {
  it('starts at the release point and moves forward (to within 1 mm at the very end)', () => {
    const tr = trajectory({ speed: 2.1, angle: 0, turn: 'ccw' }, { interval: 0.5 })
    expect(tr.t[0]).toBe(0)
    expect(tr.y[0]).toBe(0)
    for (let i = 1; i < tr.y.length; i++)
      expect(tr.y[i]!).toBeGreaterThanOrEqual(tr.y[i - 1]! - 1e-3)
    expect(tr.x.at(-1)!).toBeLessThan(0) // ccw curls left
  })
})

describe('speed-dependent friction', () => {
  it('with φ < 0 the stone brakes harder at the end, so more of the trip is spent early', () => {
    // Same stopping distance under both models. Friction that rises as the stone
    // slows makes the final slow phase shorter, so y(t) is less parabolic
    // (Jensen & Shegelski's λ_y < 2).
    const dry = { ...DEFAULT_PARAMS, frictionExponent: 0 }
    const wet = { ...DEFAULT_PARAMS, mu: 0.0075, frictionExponent: -0.5 }
    const vd = speedToStopAt(0, 'cw', { params: dry })
    const vw = speedToStopAt(0, 'cw', { params: wet })
    const sd = shotStats({ speed: vd, angle: 0, turn: 'cw' }, { params: dry })
    const sw = shotStats({ speed: vw, angle: 0, turn: 'cw' }, { params: wet })
    expect(sd.restY).toBeCloseTo(0, 2)
    expect(sw.restY).toBeCloseTo(0, 2)
    // Fraction of the total time spent before the far hog line.
    expect(sw.hogToHog! / sw.duration).toBeGreaterThan(sd.hogToHog! / sd.duration)
  })
})
