/**
 * Game state: the stones on the sheet, plus rules-based queries on them
 * (in play, in the house, scoring).
 */
import { HALF_WIDTH, HOUSE_RADIUS, LINES } from './sheet.ts'
import { STONE_RADIUS, type Stone, type Team } from './stone.ts'
import { distance, length, type Vec2 } from './vec.ts'

export interface GameState {
  readonly stones: readonly Stone[]
}

export const emptyState = (): GameState => ({ stones: [] })

export const distanceToButton = (pos: Vec2): number => length(pos)

/** A stone counts as in the house if any part of it is over the 12-foot ring. */
export const isInHouse = (stone: Stone): boolean =>
  distanceToButton(stone.pos) <= HOUSE_RADIUS + STONE_RADIUS

/**
 * Is a stone still in play at the target end? It is out if it touches a side
 * line or is entirely past the back line. (The hog-line rule for a thrown stone
 * that stops short is applied by the simulator, which knows which stone was thrown.)
 */
export const isInPlay = (stone: Stone): boolean =>
  Math.abs(stone.pos.x) + STONE_RADIUS < HALF_WIDTH && stone.pos.y - STONE_RADIUS <= LINES.backLine

/** Do two stones overlap? */
export const overlaps = (a: Vec2, b: Vec2): boolean => distance(a, b) < 2 * STONE_RADIUS

/**
 * Can a resting stone be placed at `pos`? It must be in play, at or past the
 * far hog line, and not overlap another stone (other than `ignoreId`, the one being moved).
 */
export const canPlace = (state: GameState, pos: Vec2, ignoreId?: string): boolean =>
  Math.abs(pos.x) + STONE_RADIUS < HALF_WIDTH &&
  pos.y - STONE_RADIUS <= LINES.backLine &&
  pos.y >= LINES.farHogLine &&
  state.stones.every((s) => s.id === ignoreId || !overlaps(s.pos, pos))

export interface Score {
  /** null for a blank end (no stones in the house). */
  readonly team: Team | null
  readonly points: number
}

/**
 * Score as the end currently stands: the team with the stone closest to the
 * button scores one point per stone of theirs in the house that is closer than
 * the opponent's closest stone in the house.
 */
export const score = (state: GameState): Score => {
  const inHouse = state.stones
    .filter((s) => isInPlay(s) && isInHouse(s))
    .map((s) => ({ team: s.team, d: distanceToButton(s.pos) }))
    .sort((a, b) => a.d - b.d)

  const first = inHouse[0]
  if (!first) return { team: null, points: 0 }

  let points = 0
  for (const s of inHouse) {
    if (s.team !== first.team) break
    points++
  }
  return { team: first.team, points }
}

/** True if every stone has stopped moving and rotating. */
export const isAtRest = (state: GameState, eps = 1e-6): boolean =>
  state.stones.every((s) => length(s.vel) < eps && Math.abs(s.omega) < eps)
