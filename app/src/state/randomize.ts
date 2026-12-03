/**
 * Random positions that look like real ones. Where stones lie and how many each
 * team has in play are drawn from aggregate counts of the CurlIT shot data
 * (CSAS 2026 Data Challenge; see analysis/curlit.py, which writes the data file).
 * Stone counts come from mixed doubles, where teams play 6 stones, so they are
 * scaled up a little for the 8-stone game.
 */
import {
  STONES_PER_TEAM,
  canPlace,
  nextStoneId,
  otherTeam,
  restingStone,
  type GameState,
  type Team,
} from '@curling/engine'
import density from '../data/position-density.json'

export type Rng = () => number

/** Index drawn with probability proportional to `weights`. */
const pick = (weights: readonly number[], rng: Rng): number => {
  const total = weights.reduce((a, b) => a + b, 0)
  let u = rng() * total
  for (let i = 0; i < weights.length; i++) {
    u -= weights[i]!
    if (u < 0) return i
  }
  return weights.length - 1
}

const cells = density.counts.flatMap((col, i) => col.map((n, j) => ({ i, j, n })))
const cellWeights = cells.map((c) => c.n)
const countPairs = density.stonesInPlay.flatMap((row, a) => row.map((n, b) => ({ a, b, n })))

/** Mixed doubles has 6 stones a side; stretch counts toward the 8-stone game. */
const scaleCount = (n: number, rng: Rng) =>
  Math.min(STONES_PER_TEAM, Math.floor((n * STONES_PER_TEAM) / 6 + rng()))

/**
 * A random position with `thrower` to play next. Stone positions are sampled
 * from the real-game density (uniform within each 25 cm cell); stones that
 * would overlap or be out of play are re-drawn.
 */
export const randomPosition = (thrower: Team, rng: Rng = Math.random): GameState => {
  const pair =
    countPairs[
      pick(
        countPairs.map((p) => p.n),
        rng,
      )
    ]!
  // In the data, `a` counts the team that just threw, so the team to throw now has `b`.
  const counts: Record<Team, number> = {
    [thrower]: scaleCount(pair.b, rng),
    [otherTeam(thrower)]: scaleCount(pair.a, rng),
  } as Record<Team, number>

  let state: GameState = { stones: [] }
  for (const team of [thrower, otherTeam(thrower)]) {
    for (let k = 0; k < counts[team]; k++) {
      for (let attempt = 0; attempt < 50; attempt++) {
        const c = cells[pick(cellWeights, rng)]!
        const pos = {
          x: density.x0 + (c.i + rng()) * density.cell,
          y: density.y0 + (c.j + rng()) * density.cell,
        }
        if (canPlace(state, pos)) {
          state = { stones: [...state.stones, restingStone(nextStoneId(state, team), team, pos)] }
          break
        }
      }
    }
  }
  return state
}
