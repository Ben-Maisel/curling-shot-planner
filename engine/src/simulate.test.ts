import { describe, expect, it } from 'vitest'
import { speedToStopAt } from './measure.ts'
import { DEFAULT_PARAMS } from './physics.ts'
import { HALF_WIDTH, LINES, RELEASE_Y } from './sheet.ts'
import type { Shot } from './shot.ts'
import { simulate, simulateShot } from './simulate.ts'
import type { GameState } from './state.ts'
import { restingStone, STONE_RADIUS } from './stone.ts'
import { deg } from './units.ts'
import { distance, vec } from './vec.ts'

const EMPTY: GameState = { stones: [] }
const DRAW_SPEED = speedToStopAt(0) // button weight with the default (calibrated) parameters

const finalOf = (r: ReturnType<typeof simulateShot>) =>
  r.final.stones.find((s) => s.id === r.thrownId)

describe('single stone', () => {
  it('with constant friction, a stone with no spin goes straight and stops at v²/(2μg)', () => {
    const v = 1.9
    const params = { frictionExponent: 0 }
    const r = simulateShot(EMPTY, { speed: v, angle: 0, turn: 'cw', spinRate: 0 }, 'red', {
      params,
    })
    const s = finalOf(r)!
    const expected = RELEASE_Y + (v * v) / (2 * DEFAULT_PARAMS.mu * DEFAULT_PARAMS.g)
    expect(s.pos.x).toBe(0)
    expect(s.pos.y).toBeCloseTo(expected, 2)
  })

  it('a stone with no spin goes straight', () => {
    const r = simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'cw', spinRate: 0 }, 'red')
    expect(finalOf(r)!.pos.x).toBe(0)
  })

  it('clockwise curls right (+x), counter-clockwise curls left, by mirror-equal amounts', () => {
    const cw = finalOf(simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'cw' }, 'red'))!
    const ccw = finalOf(simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'ccw' }, 'red'))!
    expect(cw.pos.x).toBeGreaterThan(0)
    expect(ccw.pos.x).toBeCloseTo(-cw.pos.x, 10)
    expect(ccw.pos.y).toBeCloseTo(cw.pos.y, 10)
  })

  it('draw weight reaches the house with about 1–1.5 m of curl in a realistic time', () => {
    const r = simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'cw' }, 'red')
    const s = finalOf(r)!
    expect(Math.abs(s.pos.y)).toBeLessThan(0.5)
    expect(s.pos.x).toBeGreaterThan(1.0)
    expect(s.pos.x).toBeLessThan(1.5)
    expect(r.duration).toBeGreaterThan(22)
    expect(r.duration).toBeLessThan(30)
  })

  it('curl is nearly independent of rotation rate', () => {
    const slow = finalOf(
      simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'cw', spinRate: 0.8 }, 'red'),
    )!
    const fast = finalOf(
      simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'cw', spinRate: 3 }, 'red'),
    )!
    expect(Math.abs(slow.pos.x - fast.pos.x)).toBeLessThan(0.1)
  })

  it('removes a thrown stone that stops short of the hog line', () => {
    const r = simulateShot(EMPTY, { speed: 1.5, angle: 0, turn: 'cw' }, 'red')
    expect(r.final.stones).toHaveLength(0)
    expect(r.removed).toEqual([expect.objectContaining({ id: r.thrownId, reason: 'hog' })])
  })

  it('removes a stone that goes through the house past the back line', () => {
    const r = simulateShot(EMPTY, { speed: 3, angle: 0, turn: 'cw' }, 'red')
    expect(r.removed).toEqual([expect.objectContaining({ reason: 'back' })])
  })

  it('removes a stone that touches a side line', () => {
    const r = simulateShot(EMPTY, { speed: 2.5, angle: deg(5), turn: 'cw' }, 'red')
    expect(r.removed).toEqual([expect.objectContaining({ reason: 'side' })])
  })
})

describe('collisions', () => {
  // Aim angle that puts a cw takeout on the button: the stone curls right, so aim slightly left.
  const takeoutAt = (state: GameState, shot: Partial<Shot> = {}) =>
    simulateShot(state, { speed: 3, angle: deg(-0.32), turn: 'cw', ...shot }, 'red')

  it('a takeout on a stone on the button removes it and the shooter stays in play', () => {
    const state: GameState = { stones: [restingStone('y1', 'yellow', vec(0, 0))] }
    const r = takeoutAt(state)
    expect(r.collisions.length).toBeGreaterThanOrEqual(1)
    expect(r.collisions[0]).toMatchObject({ a: 'y1', b: r.thrownId })
    expect(r.removed.map((x) => x.id)).toContain('y1')
  })

  it('a hit stone is not hogged even if it stops short', () => {
    // Guard far out front; a slow shot taps it and stops short of the hog line.
    const guard = restingStone('y1', 'yellow', vec(0, LINES.farHogLine + 0.05))
    const r = simulateShot(
      { stones: [guard] },
      { speed: 2.0, angle: 0, turn: 'cw', spinRate: 0 },
      'red',
    )
    expect(r.collisions.length).toBeGreaterThanOrEqual(1)
    expect(r.removed.find((x) => x.reason === 'hog')).toBeUndefined()
  })

  it('stones never end overlapping', () => {
    const state: GameState = {
      stones: [
        restingStone('y1', 'yellow', vec(0, 0)),
        restingStone('y2', 'yellow', vec(0.05, 2 * STONE_RADIUS + 0.001)), // touching behind
        restingStone('r1', 'red', vec(-0.4, -0.6)),
        restingStone('y3', 'yellow', vec(0.6, -0.4)),
      ],
    }
    for (const angle of [-0.6, -0.4, -0.3, -0.2, 0]) {
      const r = takeoutAt(state, { angle: deg(angle) })
      const s = r.final.stones
      for (let i = 0; i < s.length; i++)
        for (let j = i + 1; j < s.length; j++)
          expect(distance(s[i]!.pos, s[j]!.pos)).toBeGreaterThan(2 * STONE_RADIUS - 1e-6)
    }
  })

  it('passes momentum down a line of touching stones (freeze chain)', () => {
    const state: GameState = {
      stones: [
        restingStone('a', 'yellow', vec(0, 0)),
        restingStone('b', 'yellow', vec(0, 2 * STONE_RADIUS)),
      ],
    }
    // A straight, spinless stone runs into the back of 'a' on the center line.
    const r = simulateShot(state, { speed: 2.3, angle: 0, turn: 'cw', spinRate: 0 }, 'red')
    const b = r.final.stones.find((s) => s.id === 'b')
    const moved = b ? b.pos.y > 2 * STONE_RADIUS + 0.1 : true // moved or knocked out
    expect(moved).toBe(true)
  })
})

describe('simulate', () => {
  it('is deterministic', () => {
    const state: GameState = {
      stones: [
        restingStone('y1', 'yellow', vec(0.2, 0.1)),
        restingStone('r1', 'red', vec(-0.5, -1)),
      ],
    }
    const shot: Shot = { speed: 2.6, angle: deg(-0.2), turn: 'ccw' }
    expect(simulateShot(state, shot, 'red')).toEqual(simulateShot(state, shot, 'red'))
  })

  it('leaves a state of resting stones unchanged', () => {
    const state: GameState = { stones: [restingStone('y1', 'yellow', vec(0.3, 0.3))] }
    const r = simulate(state)
    expect(r.duration).toBe(0)
    expect(r.final.stones[0]!.pos).toEqual(vec(0.3, 0.3))
  })

  it('records frames from t = 0 to the end when asked', () => {
    const r = simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'cw' }, 'red', {
      frameInterval: 1 / 30,
    })
    const frames = r.frames!
    expect(frames[0]!.time).toBe(0)
    expect(frames.at(-1)!.time).toBeCloseTo(r.duration)
    expect(frames.length).toBeGreaterThan(r.duration * 30 - 2)
    const last = frames.at(-1)!.stones[0]!
    const fin = r.final.stones[0]!
    expect(last.x).toBe(fin.pos.x)
    expect(last.y).toBe(fin.pos.y)
  })

  it('keeps every stone within the sheet while in play', () => {
    const r = simulateShot(EMPTY, { speed: 2.4, angle: deg(3), turn: 'cw' }, 'red', {
      frameInterval: 0.05,
    })
    for (const f of r.frames!)
      for (const s of f.stones) expect(Math.abs(s.x) + STONE_RADIUS).toBeLessThan(HALF_WIDTH)
  })
})

describe('adaptive steps', () => {
  const fine = { dt: 0.002, maxStep: 0.002 }
  const restOf = (r: ReturnType<typeof simulateShot>, id: string) =>
    r.final.stones.find((s) => s.id === id)?.pos

  it('long steps on an open sheet land within a millimeter of a fine fixed step', () => {
    for (const shot of [
      { speed: DRAW_SPEED, angle: deg(-2.4), turn: 'cw' as const },
      { speed: 1.8, angle: deg(1.5), turn: 'ccw' as const },
    ]) {
      const a = simulateShot(EMPTY, shot, 'red', fine)
      const b = simulateShot(EMPTY, shot, 'red')
      expect(distance(restOf(a, a.thrownId)!, restOf(b, b.thrownId)!)).toBeLessThan(0.001)
    }
  })

  it('collisions still resolve the same way', () => {
    const state: GameState = {
      stones: [
        restingStone('y', 'yellow', vec(0.1, 0)),
        restingStone('g', 'yellow', vec(-0.5, -3)),
      ],
    }
    const shot = { speed: 2.4, angle: deg(-1.6), turn: 'cw' as const }
    const a = simulateShot(state, shot, 'red', fine)
    const b = simulateShot(state, shot, 'red')
    expect(a.collisions.length).toBeGreaterThan(0)
    expect(b.collisions.map((c) => c.b)).toEqual(a.collisions.map((c) => c.b))
    expect(b.removed.map((r) => r.id).sort()).toEqual(a.removed.map((r) => r.id).sort())
    for (const s of a.final.stones) expect(distance(s.pos, restOf(b, s.id)!)).toBeLessThan(0.01)
  })

  it('recording frames keeps fixed steps, so animation is smooth', () => {
    const r = simulateShot(EMPTY, { speed: DRAW_SPEED, angle: 0, turn: 'cw' }, 'red', {
      frameInterval: 0.05,
    })
    const gaps = r.frames!.slice(1).map((f, i) => f.time - r.frames![i]!.time)
    expect(Math.max(...gaps.slice(0, -1))).toBeLessThan(0.05 + 0.011)
  })
})
