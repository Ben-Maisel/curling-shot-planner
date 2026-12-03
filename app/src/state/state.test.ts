import {
  STONES_PER_TEAM,
  canPlace,
  evaluate,
  restingStone,
  simulateShot,
  vec,
  type GameState,
} from '@curling/engine'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_GOAL, goalProblem, guardRegion, resolveGoal, toEngineGoal } from './goal.ts'
import { PRESETS } from './presets.ts'
import { randomPosition } from './randomize.ts'
import { useApp } from './store.ts'
import { decodeShared, encodeShared } from './url.ts'

/** Small deterministic generator for repeatable random positions. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32
  return seed / 2 ** 32
}

const HOUSE: GameState = {
  stones: [
    restingStone('red-1', 'red', vec(0.2, 0.3)),
    restingStone('yellow-1', 'yellow', vec(-0.3, -0.4)),
    restingStone('yellow-2', 'yellow', vec(0.8, -3.2)),
  ],
}

describe('shareable links', () => {
  it('round-trip the position, team and goal (to the centimeter)', () => {
    const goal = {
      kind: 'raise' as const,
      stoneId: 'yellow-2',
      spot: { x: 0.12, y: -0.5 },
      protect: ['red-1'],
    }
    const back = decodeShared(encodeShared({ state: HOUSE, team: 'yellow', goal }))!
    expect(back.team).toBe('yellow')
    expect(back.state.stones.map((s) => [s.id, s.team, s.pos.x, s.pos.y])).toEqual([
      ['red-1', 'red', 0.2, 0.3],
      ['yellow-1', 'yellow', -0.3, -0.4],
      ['yellow-2', 'yellow', 0.8, -3.2],
    ])
    expect(back.goal).toEqual({ ...goal, points: undefined })
  })

  it('renumber stones and keep goal references pointing at the same stones', () => {
    const odd: GameState = {
      stones: [restingStone('r9', 'red', vec(0, 0)), restingStone('y7', 'yellow', vec(1, 1))],
    }
    const back = decodeShared(
      encodeShared({
        state: odd,
        team: 'red',
        goal: { kind: 'takeout', stoneId: 'y7', protect: ['r9'] },
      }),
    )!
    expect(back.goal.stoneId).toBe('yellow-1')
    expect(back.goal.protect).toEqual(['red-1'])
  })

  it('reject anything else', () => {
    for (const h of [
      '',
      '#',
      '#nonsense',
      `#${btoa('{"v":2}')}`,
      `#${btoa('{"v":1,"s":[1,2],"t":"r","g":{"k":"draw"}}')}`,
    ])
      expect(decodeShared(h)).toBeNull()
  })
})

describe('goals', () => {
  it('fill in a sensible target and spot', () => {
    const g = resolveGoal({ kind: 'takeout', protect: [] }, HOUSE, 'red')
    expect(g.stoneId).toBe('yellow-1') // the opponent's stone nearest the button
    expect(resolveGoal({ kind: 'raise', protect: [] }, HOUSE, 'yellow').stoneId).toBe('yellow-2') // own guard
    expect(resolveGoal({ kind: 'guard', protect: [] }, HOUSE, 'red').spot).toBeDefined()
  })

  it('drop references to stones that are gone, and never protect the target', () => {
    const g = resolveGoal(
      { kind: 'takeout', stoneId: 'yellow-9', protect: ['red-1', 'red-5', 'yellow-1'] },
      HOUSE,
      'red',
    )
    expect(g.stoneId).toBe('yellow-1')
    expect(g.protect).toEqual(['red-1'])
  })

  it('explain what is missing', () => {
    expect(goalProblem({ kind: 'takeout', protect: [] }, { stones: [] }, 'red')).toMatch(/stone/)
    expect(goalProblem(DEFAULT_GOAL, { stones: [] }, 'red')).toBeNull()
  })

  it('keep a guard region in front of the house, whatever spot is clicked', () => {
    for (const spot of [vec(0, 0), vec(3, -1), vec(-1, -9)]) {
      const r = guardRegion(spot)
      expect(r.yMax).toBeLessThan(-1.83)
      expect(r.yMin).toBeGreaterThan(-6.4)
      expect(r.xMax - r.xMin).toBeCloseTo(1, 6)
    }
  })

  it('turn into engine goals that score shots', () => {
    const goal = toEngineGoal(
      { kind: 'hitStay', stoneId: 'yellow-1', protect: ['red-1'] },
      HOUSE,
      'red',
    )
    expect(goal.terms.map((t) => t.kind)).toEqual(['remove', 'drawTo', 'keep'])
    const r = simulateShot(
      HOUSE,
      { speed: 3, angle: Math.atan(-0.3 / 28.35), turn: 'cw', spinRate: 0 },
      'red',
    )
    expect(evaluate(goal, HOUSE, r).terms[0]!.satisfied).toBe(true)
  })

  it('every preset has a goal that can be planned', () => {
    for (const p of PRESETS)
      expect({ [p.name]: goalProblem(p.goal, p.state, p.team) }).toEqual({ [p.name]: null })
  })
})

describe('random positions', () => {
  it('are legal, within the stone limit, and mostly around the house', () => {
    let inFront = 0
    let total = 0
    for (let k = 0; k < 40; k++) {
      const state = randomPosition('red', seeded(k + 1))
      for (const team of ['red', 'yellow'] as const)
        expect(state.stones.filter((s) => s.team === team).length).toBeLessThanOrEqual(
          STONES_PER_TEAM,
        )
      expect(new Set(state.stones.map((s) => s.id)).size).toBe(state.stones.length)
      state.stones.forEach((s, i) => {
        const others = { stones: state.stones.filter((_, j) => j !== i) }
        expect(canPlace(others, s.pos)).toBe(true)
        total++
        if (s.pos.y > -2.5) inFront++
      })
    }
    expect(total).toBeGreaterThan(100)
    expect(inFront / total).toBeGreaterThan(0.5)
  })
})

describe('store', () => {
  beforeEach(() => {
    useApp.setState({
      position: HOUSE,
      angles: {},
      past: [],
      future: [],
      playback: null,
      team: 'red',
    })
  })

  it('places, moves and removes stones, each as one undo step', () => {
    const app = useApp.getState()
    expect(app.placeStone(vec(-1, 1))).toBe(true)
    expect(useApp.getState().position.stones).toHaveLength(4)
    expect(app.placeStone(vec(-1, 1))).toBe(false) // overlaps
    const id = useApp.getState().selectedId!
    app.startDrag()
    app.dragStone(id, vec(-1.1, 1))
    app.dragStone(id, vec(-1.2, 1))
    app.endDrag()
    app.removeStone('red-1')
    expect(useApp.getState().past).toHaveLength(3)
    app.undo()
    app.undo()
    expect(useApp.getState().position.stones.find((s) => s.id === id)!.pos).toEqual(vec(-1, 1))
    app.redo()
    expect(useApp.getState().position.stones.find((s) => s.id === id)!.pos).toEqual(vec(-1.2, 1))
  })

  it('a throw commits the result, plays back, and undoes in one step', () => {
    const app = useApp.getState()
    app.setShot({ speed: 3, aimDeg: (Math.atan(-0.3 / 28.35) * 180) / Math.PI, turn: 'cw' })
    app.throwShot()
    const s = useApp.getState()
    expect(s.playback?.playing).toBe(true)
    expect(s.position).toBe(s.playback!.result.final)
    expect(s.lastResult!.thrownId).toBe('red-2')
    app.setPlaybackTime(1e9)
    expect(useApp.getState().playback!.t).toBe(s.playback!.result.duration)
    app.undo()
    expect(useApp.getState().position).toBe(HOUSE)
    expect(useApp.getState().playback).toBeNull()
  })
})
