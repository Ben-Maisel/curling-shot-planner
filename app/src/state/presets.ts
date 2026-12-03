/** Common situations to start from, each with a fitting goal. Red throws next. */
import { restingStone, vec, type GameState, type Team } from '@curling/engine'
import type { GoalSpec } from './goal.ts'

export interface Preset {
  readonly name: string
  readonly description: string
  readonly state: GameState
  readonly team: Team
  readonly goal: GoalSpec
}

const stones = (...list: [string, Team, number, number][]): GameState => ({
  stones: list.map(([id, team, x, y]) => restingStone(id, team, vec(x, y))),
})

export const PRESETS: readonly Preset[] = [
  {
    name: 'Empty sheet',
    description: 'First stone of the end.',
    state: { stones: [] },
    team: 'red',
    goal: { kind: 'guard', spot: { x: 0, y: -3.6 }, protect: [] },
  },
  {
    name: 'Open hit',
    description: 'Yellow sits alone in the four-foot.',
    state: stones(['yellow-1', 'yellow', -0.35, 0.25]),
    team: 'red',
    goal: { kind: 'hitStay', stoneId: 'yellow-1', protect: [] },
  },
  {
    name: 'Come around',
    description: 'Red has a corner guard; draw behind it.',
    state: stones(['red-1', 'red', -0.95, -3.1], ['yellow-1', 'yellow', 0.6, 1.1]),
    team: 'red',
    goal: { kind: 'draw', spot: { x: -0.75, y: 0.1 }, protect: ['red-1'] },
  },
  {
    name: 'Center guard',
    description: 'Yellow is guarded on the center line.',
    state: stones(['yellow-1', 'yellow', 0.05, -3.4], ['yellow-2', 'yellow', -0.1, 0.35]),
    team: 'red',
    goal: { kind: 'lie', points: 1, protect: [] },
  },
  {
    name: 'Double',
    description: 'Two yellows to remove in one shot.',
    state: stones(
      ['yellow-1', 'yellow', -0.75, 0.15],
      ['yellow-2', 'yellow', 0.55, 0.95],
      ['red-1', 'red', 0.1, 1.6],
    ),
    team: 'red',
    goal: { kind: 'lie', points: 1, protect: ['red-1'] },
  },
  {
    name: 'Raise',
    description: 'A red guard can be promoted to the button.',
    state: stones(['red-1', 'red', 0.25, -2.9], ['yellow-1', 'yellow', -0.6, 0.6]),
    team: 'red',
    goal: { kind: 'raise', stoneId: 'red-1', spot: { x: 0, y: 0 }, protect: [] },
  },
  {
    name: 'Crowded house',
    description: 'Mid-end, red down one.',
    state: stones(
      ['red-1', 'red', 0.25, 0.35],
      ['red-2', 'red', -0.9, -0.6],
      ['red-3', 'red', 0.3, -3.2],
      ['yellow-1', 'yellow', -0.15, -0.55],
      ['yellow-2', 'yellow', 1.1, 1.0],
      ['yellow-3', 'yellow', -0.6, -4.1],
    ),
    team: 'red',
    goal: { kind: 'takeout', stoneId: 'yellow-1', protect: ['red-1'] },
  },
]
