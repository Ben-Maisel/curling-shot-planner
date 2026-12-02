import { describe, expect, it } from 'vitest'
import { HALF_WIDTH, HOUSE_RADIUS, LINES } from './sheet.ts'
import { canPlace, isInHouse, isInPlay, score, type GameState } from './state.ts'
import { restingStone, STONE_RADIUS, type Team } from './stone.ts'
import { vec } from './vec.ts'

let n = 0
const at = (team: Team, x: number, y: number) => restingStone(`s${n++}`, team, vec(x, y))
const state = (...stones: ReturnType<typeof at>[]): GameState => ({ stones })

describe('isInHouse', () => {
  it('counts a stone just biting the 12-foot', () => {
    expect(isInHouse(at('red', 0, HOUSE_RADIUS + STONE_RADIUS - 0.001))).toBe(true)
    expect(isInHouse(at('red', 0, HOUSE_RADIUS + STONE_RADIUS + 0.001))).toBe(false)
  })
})

describe('isInPlay', () => {
  it('removes stones touching a side line', () => {
    expect(isInPlay(at('red', HALF_WIDTH - STONE_RADIUS - 0.01, 0))).toBe(true)
    expect(isInPlay(at('red', -(HALF_WIDTH - STONE_RADIUS + 0.01), 0))).toBe(false)
  })

  it('removes stones entirely past the back line', () => {
    expect(isInPlay(at('red', 0, LINES.backLine + STONE_RADIUS - 0.01))).toBe(true)
    expect(isInPlay(at('red', 0, LINES.backLine + STONE_RADIUS + 0.01))).toBe(false)
  })
})

describe('canPlace', () => {
  it('rejects overlaps but allows touching stones', () => {
    const s = state(at('red', 0, 0))
    expect(canPlace(s, vec(2 * STONE_RADIUS - 0.01, 0))).toBe(false)
    expect(canPlace(s, vec(2 * STONE_RADIUS, 0))).toBe(true)
  })

  it('ignores the stone being moved', () => {
    const stone = at('red', 0, 0)
    expect(canPlace(state(stone), vec(0.05, 0), stone.id)).toBe(true)
  })

  it('rejects positions short of the far hog line', () => {
    expect(canPlace(state(), vec(0, LINES.farHogLine - 0.1))).toBe(false)
  })
})

describe('score', () => {
  it('is a blank end with nothing in the house', () => {
    expect(score(state(at('red', 0, -4)))).toEqual({ team: null, points: 0 })
  })

  it('counts stones closer than the best opponent stone', () => {
    const s = state(
      at('red', 0, 0.1),
      at('red', 0.5, 0),
      at('yellow', -0.9, 0),
      at('red', 1.2, 0), // farther than yellow: does not count
    )
    expect(score(s)).toEqual({ team: 'red', points: 2 })
  })

  it('ignores stones out of play and outside the house', () => {
    const s = state(
      at('yellow', 0, LINES.backLine + 1), // out of play
      at('yellow', 0, -3), // guard, not in house
      at('red', 1.0, 0),
    )
    expect(score(s)).toEqual({ team: 'red', points: 1 })
  })
})
