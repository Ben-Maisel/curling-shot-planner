import { describe, expect, it } from 'vitest'
import { HOUSE_RADIUS, LINES, RELEASE_Y, RING_RADII } from './sheet.ts'
import { DEFAULT_SPIN_RATE, stoneFromShot } from './shot.ts'
import { STONE_RADIUS } from './stone.ts'
import { deg, ft } from './units.ts'

describe('sheet geometry', () => {
  it('matches the WCF distances', () => {
    expect(LINES.farHogLine - LINES.nearHogLine).toBeCloseTo(ft(72)) // hog to hog
    expect(LINES.end - LINES.start).toBeCloseTo(ft(150)) // full sheet
    expect(LINES.teeLine - LINES.nearTeeLine).toBeCloseTo(34.747, 3)
    expect(HOUSE_RADIUS).toBeCloseTo(1.829, 3)
  })

  it('orders lines from the delivering end to the target end', () => {
    const ys = [
      LINES.start,
      LINES.hack,
      LINES.nearTeeLine,
      LINES.nearHogLine,
      LINES.farHogLine,
      LINES.teeLine,
      LINES.backLine,
      LINES.end,
    ]
    expect([...ys].sort((a, b) => a - b)).toEqual(ys)
  })

  it('has rings nested from the 12-foot down to the button', () => {
    const r = RING_RADII
    expect(r.twelveFoot > r.eightFoot && r.eightFoot > r.fourFoot && r.fourFoot > r.button).toBe(
      true,
    )
  })

  it('uses a stone radius from the 36 in max circumference', () => {
    expect(STONE_RADIUS).toBeCloseTo(0.1455, 4)
  })
})

describe('stoneFromShot', () => {
  it('starts on the center line at the near hog line', () => {
    const s = stoneFromShot({ speed: 2, angle: 0, turn: 'cw' }, 's1', 'red')
    expect(s.pos).toEqual({ x: 0, y: RELEASE_Y })
    expect(s.vel.x).toBeCloseTo(0)
    expect(s.vel.y).toBeCloseTo(2)
  })

  it('aims toward +x for a positive angle', () => {
    const s = stoneFromShot({ speed: 2, angle: deg(2), turn: 'cw' }, 's1', 'red')
    expect(s.vel.x).toBeGreaterThan(0)
    expect(Math.hypot(s.vel.x, s.vel.y)).toBeCloseTo(2)
  })

  it('maps clockwise to negative omega and counter-clockwise to positive', () => {
    expect(stoneFromShot({ speed: 2, angle: 0, turn: 'cw' }, 'a', 'red').omega).toBe(
      -DEFAULT_SPIN_RATE,
    )
    expect(stoneFromShot({ speed: 2, angle: 0, turn: 'ccw', spinRate: 3 }, 'b', 'red').omega).toBe(
      3,
    )
  })
})
