import { describe, expect, it } from 'vitest'
import {
  combine,
  distanceToOut,
  drawGoal,
  evaluate,
  evaluateShot,
  guardGoal,
  HOG_PENALTY,
  MISS_PENALTY,
  protect,
  raiseGoal,
  scoreGoal,
  scoreShortfall,
  takeoutGoal,
  type Goal,
} from './goals.ts'
import { shotStats, speedToStopAt } from './measure.ts'
import { HALF_WIDTH, LINES, RELEASE_Y } from './sheet.ts'
import type { Shot } from './shot.ts'
import { simulateShot } from './simulate.ts'
import type { GameState } from './state.ts'
import { restingStone, STONE_RADIUS } from './stone.ts'
import { deg } from './units.ts'
import { distance, vec } from './vec.ts'

const EMPTY: GameState = { stones: [] }
/** A no-spin shot goes dead straight, which makes the geometry of these tests exact. */
const straight = (speed: number, angle = 0): Shot => ({ speed, angle, turn: 'cw', spinRate: 0 })

const ON_BUTTON: GameState = { stones: [restingStone('yellow-1', 'yellow', vec(0, 0))] }

describe('draw', () => {
  const speed = speedToStopAt(0)
  const curl = shotStats({ speed, angle: 0, turn: 'cw' }).curl
  const aimed: Shot = { speed, angle: -Math.atan(curl / -RELEASE_Y), turn: 'cw' }

  it('a draw aimed for its curl lands on the button and succeeds', () => {
    const e = evaluateShot(drawGoal(), EMPTY, aimed, 'red')
    expect(e.loss).toBeLessThan(0.15)
    expect(e.success).toBe(true)
  })

  it('the loss grows with the weight error', () => {
    const losses = [0, 0.02, 0.04, 0.08].map(
      (dv) => evaluateShot(drawGoal(), EMPTY, { ...aimed, speed: speed * (1 + dv) }, 'red').loss,
    )
    for (let i = 1; i < losses.length; i++) expect(losses[i]).toBeGreaterThan(losses[i - 1]!)
    expect(evaluateShot(drawGoal(), EMPTY, { ...aimed, speed: speed * 1.08 }, 'red').success).toBe(
      false,
    )
  })

  it('a stone through the back line scores worse than one that stopped in the house', () => {
    const through = evaluateShot(drawGoal(), EMPTY, straight(2.2), 'red')
    const short = evaluateShot(
      drawGoal(),
      EMPTY,
      straight(speedToStopAt(-1.5, 'cw', { spinRate: 0 })),
      'red',
    )
    expect(through.result.removed[0]?.reason).toBe('back')
    expect(through.loss).toBeGreaterThan(short.loss)
  })

  it('a hogged stone carries the hog penalty', () => {
    const e = evaluateShot(drawGoal(), EMPTY, straight(1.0), 'red')
    expect(e.success).toBe(false)
    expect(e.loss).toBeGreaterThan(HOG_PENALTY)
    expect(e.terms.find((t) => t.kind === 'hog')?.satisfied).toBe(false)
  })
})

describe('takeout', () => {
  const goal = takeoutGoal(ON_BUTTON, 'yellow-1')

  it('a square hit at takeout weight removes the stone; the shooter stays', () => {
    const e = evaluateShot(goal, ON_BUTTON, straight(3), 'red')
    expect(e.success).toBe(true)
    expect(e.loss).toBe(0)
    const stay = evaluateShot(
      takeoutGoal(ON_BUTTON, 'yellow-1', 'stay'),
      ON_BUTTON,
      straight(3),
      'red',
    )
    expect(stay.success).toBe(true)
    const peel = evaluateShot(
      takeoutGoal(ON_BUTTON, 'yellow-1', 'out'),
      ON_BUTTON,
      straight(3),
      'red',
    )
    expect(peel.success).toBe(false)
    expect(peel.terms.find((t) => t.kind === 'remove')?.satisfied).toBe(true)
  })

  it('a hit that leaves the stone in play beats any miss, and closer misses beat wider ones', () => {
    const soft = evaluateShot(
      goal,
      ON_BUTTON,
      straight(speedToStopAt(0.6, 'cw', { spinRate: 0 })),
      'red',
    )
    expect(soft.result.collisions.length).toBeGreaterThan(0)
    expect(soft.success).toBe(false)
    expect(soft.loss).toBeLessThan(MISS_PENALTY)

    const near = evaluateShot(goal, ON_BUTTON, straight(3, deg(0.7)), 'red')
    const wide = evaluateShot(goal, ON_BUTTON, straight(3, deg(2)), 'red')
    expect(near.result.collisions).toHaveLength(0)
    expect(near.loss).toBeGreaterThanOrEqual(MISS_PENALTY)
    expect(wide.loss).toBeGreaterThan(near.loss)
    // The miss distance is the gap between the stones' edges at the closest point.
    const passX = -RELEASE_Y * Math.tan(deg(0.7))
    expect(near.loss - MISS_PENALTY).toBeCloseTo(passX - 2 * STONE_RADIUS, 2)
  })

  it('a stone that is not on the sheet is an error', () => {
    expect(() => takeoutGoal(EMPTY, 'yellow-1')).toThrow(/yellow-1/)
    const r = simulateShot(EMPTY, straight(3), 'red')
    expect(() => evaluate({ terms: [{ kind: 'remove', id: 'nope' }] }, EMPTY, r)).toThrow(/nope/)
  })
})

describe('guard', () => {
  const speed = speedToStopAt(-4, 'cw', { spinRate: 0 })

  it('a straight shot stopping 4 m short of the tee is a center guard, not a corner guard', () => {
    expect(evaluateShot(guardGoal('center'), EMPTY, straight(speed), 'red').success).toBe(true)
    const corner = evaluateShot(guardGoal('right'), EMPTY, straight(speed), 'red')
    expect(corner.success).toBe(false)
    expect(corner.loss).toBeGreaterThan(0.5)
  })

  it('a stone that stops in the house is not a guard', () => {
    const e = evaluateShot(
      guardGoal(),
      EMPTY,
      straight(speedToStopAt(0, 'cw', { spinRate: 0 })),
      'red',
    )
    expect(e.success).toBe(false)
  })
})

describe('raise', () => {
  const GUARDED: GameState = { stones: [restingStone('red-1', 'red', vec(0, -3))] }
  const goal = raiseGoal('red-1')

  it('pushing the guard toward the button lowers the loss; missing it costs more than doing nothing', () => {
    const before = 3
    const hit = evaluateShot(
      goal,
      GUARDED,
      straight(speedToStopAt(-1, 'cw', { spinRate: 0 })),
      'red',
    )
    expect(hit.result.collisions.length).toBeGreaterThan(0)
    expect(hit.loss).toBeLessThan(before)
    const miss = evaluateShot(
      goal,
      GUARDED,
      straight(speedToStopAt(-1, 'cw', { spinRate: 0 }), deg(2)),
      'red',
    )
    expect(miss.loss).toBeGreaterThan(before)
  })

  it('there is a weight that raises it to the button', () => {
    // Bisect on speed for where the raised stone stops.
    let lo = speedToStopAt(-3.5, 'cw', { spinRate: 0 })
    let hi = 2.6
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      const r = simulateShot(GUARDED, straight(mid), 'red')
      const y = r.final.stones.find((s) => s.id === 'red-1')?.pos.y ?? Infinity
      if (y < 0) lo = mid
      else hi = mid
    }
    const e = evaluateShot(goal, GUARDED, straight(lo), 'red')
    expect(e.success).toBe(true)
  })
})

describe('protect and combine', () => {
  const state: GameState = {
    stones: [
      restingStone('yellow-1', 'yellow', vec(0, 0)),
      restingStone('red-1', 'red', vec(1.2, 1.0)),
    ],
  }

  it('a clean takeout leaves a protected stone alone', () => {
    const goal = protect(takeoutGoal(state, 'yellow-1'), ['red-1'])
    const e = evaluateShot(goal, state, straight(3), 'red')
    expect(e.success).toBe(true)
  })

  it('a shot that moves a protected stone fails the goal', () => {
    // Draw onto the button, protecting the stone that is there.
    const goal = protect(drawGoal(), ['yellow-1'])
    const e = evaluateShot(goal, state, straight(speedToStopAt(0.3, 'cw', { spinRate: 0 })), 'red')
    expect(e.terms.find((t) => t.kind === 'keep')?.satisfied).toBe(false)
    expect(e.success).toBe(false)
  })

  it('combine scales term weights', () => {
    const g = combine(
      'both',
      { goal: drawGoal(), weight: 2 },
      { goal: scoreGoal('red'), weight: 0.5 },
    )
    expect(g.terms.map((t) => t.weight)).toEqual([2, 0.5])
  })

  it('goals survive a JSON round trip', () => {
    const goal: Goal = protect(takeoutGoal(state, 'yellow-1', { rollTo: vec(-0.5, 0.2) }), [
      'red-1',
    ])
    const r = simulateShot(state, straight(3), 'red')
    expect(evaluate(JSON.parse(JSON.stringify(goal)) as Goal, state, r)).toEqual(
      evaluate(goal, state, r),
    )
  })
})

describe('score', () => {
  const at = (id: string, team: 'red' | 'yellow', y: number) => restingStone(id, team, vec(0, y))
  const stones = [at('r1', 'red', 0.2), at('y1', 'yellow', 0.5), at('r2', 'red', 1.0)]

  it('is zero exactly when the team scores that many', () => {
    expect(scoreShortfall(stones, 'red', 1)).toBe(0)
    expect(scoreShortfall(stones, 'red', 2)).toBeGreaterThan(1)
    expect(scoreShortfall(stones, 'red', 2)).toBeLessThan(2)
    expect(scoreShortfall(stones, 'yellow', 1)).toBeGreaterThan(1)
    expect(scoreShortfall([], 'red', 2)).toBe(2)
  })

  it('ranks a near miss for shot rock above a far one', () => {
    const near = scoreShortfall([at('r', 'red', 0.6), at('y', 'yellow', 0.5)], 'red', 1)
    const far = scoreShortfall([at('r', 'red', 1.6), at('y', 'yellow', 0.5)], 'red', 1)
    expect(near).toBeLessThan(far)
  })

  it('drawing to the button when the opponent lies second makes red shot', () => {
    const state: GameState = { stones: [at('y1', 'yellow', 1.0)] }
    const e = evaluateShot(
      scoreGoal('red'),
      state,
      straight(speedToStopAt(0, 'cw', { spinRate: 0 })),
      'red',
    )
    expect(e.success).toBe(true)
  })
})

describe('helpers', () => {
  it('distanceToOut', () => {
    // From the button, the nearer way out is past the back line (it must clear it entirely).
    expect(distanceToOut(vec(0, 0))).toBeCloseTo(LINES.backLine + STONE_RADIUS, 9)
    // Near a side line, that way is shorter.
    expect(distanceToOut(vec(-2, 0))).toBeCloseTo(HALF_WIDTH - STONE_RADIUS - 2, 9)
    expect(distanceToOut(vec(0, LINES.backLine + 1))).toBe(0)
  })

  it('the simulator records how close the thrown stone came to each stone', () => {
    const state: GameState = { stones: [restingStone('y', 'yellow', vec(1, 0))] }
    const r = simulateShot(state, straight(speedToStopAt(1, 'cw', { spinRate: 0 })), 'red')
    expect(r.approach?.y).toBeCloseTo(1, 1)
    const hit = simulateShot(state, straight(3, Math.atan(1 / -RELEASE_Y)), 'red')
    expect(hit.approach?.y).toBeLessThan(2 * STONE_RADIUS + 0.05)
    expect(distance(hit.removed.find((x) => x.id === 'y')!.pos, vec(1, 0))).toBeGreaterThan(1)
  })
})
