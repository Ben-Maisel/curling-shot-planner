/**
 * The goal as the user specifies it in the UI: a kind plus whatever it needs
 * (a stone, a spot on the ice) and the stones to protect. Plain data, so it can
 * live in the URL. `toEngineGoal` turns it into the engine's loss terms.
 */
import {
  DRAW_TOLERANCE,
  HALF_WIDTH,
  HOUSE_RADIUS,
  LINES,
  SHOOTER_TOLERANCE,
  SHOOTER_WEIGHT,
  STONE_RADIUS,
  distanceToButton,
  isInHouse,
  otherTeam,
  type GameState,
  type Goal,
  type Region,
  type Stone,
  type Team,
  type Term,
  type Vec2,
} from '@curling/engine'

export type GoalKind =
  'draw' | 'guard' | 'takeout' | 'hitStay' | 'hitRoll' | 'peel' | 'raise' | 'lie'

export interface GoalSpec {
  readonly kind: GoalKind
  /** Draw target, guard center, raise destination or where to roll after a hit. */
  readonly spot?: Vec2
  /** The stone to hit, raise or peel. */
  readonly stoneId?: string
  /** For 'lie': how many the throwing team must lie. */
  readonly points?: number
  /** Stones that must not move. */
  readonly protect: readonly string[]
}

interface KindInfo {
  readonly label: string
  /** Sentence shown under the goal picker: what to click. */
  readonly hint: string
  readonly needsStone: boolean
  readonly usesSpot: boolean
}

export const GOAL_KINDS: Readonly<Record<GoalKind, KindInfo>> = {
  draw: {
    label: 'Draw to a spot',
    hint: 'Click the ice to move the target.',
    needsStone: false,
    usesSpot: true,
  },
  guard: {
    label: 'Guard',
    hint: 'Click in front of the house to place the guard.',
    needsStone: false,
    usesSpot: true,
  },
  takeout: {
    label: 'Take out',
    hint: 'Click the stone to remove.',
    needsStone: true,
    usesSpot: false,
  },
  hitStay: {
    label: 'Hit and stay',
    hint: 'Click the stone to hit; the shooter should stop in its place.',
    needsStone: true,
    usesSpot: false,
  },
  hitRoll: {
    label: 'Hit and roll',
    hint: 'Click the stone to hit, then the ice where the shooter should roll to.',
    needsStone: true,
    usesSpot: true,
  },
  peel: {
    label: 'Peel',
    hint: 'Click the stone to remove; the shooter goes out too.',
    needsStone: true,
    usesSpot: false,
  },
  raise: {
    label: 'Raise / tap back',
    hint: 'Click the stone to move, then the ice where it should end up.',
    needsStone: true,
    usesSpot: true,
  },
  lie: {
    label: 'Lie shot / lie n',
    hint: 'Score at least this many if the end finished now.',
    needsStone: false,
    usesSpot: false,
  },
}

export const DEFAULT_GOAL: GoalSpec = { kind: 'draw', spot: { x: 0, y: 0 }, protect: [] }

/** Guard spots for the quick buttons, in front of the house. */
export const GUARD_SPOTS = {
  center: { x: 0, y: -3.6 },
  left: { x: -1.1, y: -3.6 },
  right: { x: 1.1, y: -3.6 },
} as const satisfies Record<string, Vec2>

/** Front edge of the house plus a stone: a guard's center must be short of this. */
const GUARD_MAX_Y = -HOUSE_RADIUS - STONE_RADIUS
const GUARD_MIN_Y = LINES.farHogLine + STONE_RADIUS

/** The area a guard centered near `spot` must stop in. */
export const guardRegion = (spot: Vec2): Region => {
  const halfW = 0.5
  const halfH = 1.2
  const y = Math.min(GUARD_MAX_Y - 0.2, Math.max(GUARD_MIN_Y + 0.2, spot.y))
  const x = Math.min(
    HALF_WIDTH - STONE_RADIUS - 0.1,
    Math.max(-HALF_WIDTH + STONE_RADIUS + 0.1, spot.x),
  )
  return {
    xMin: x - halfW,
    xMax: x + halfW,
    yMin: Math.max(GUARD_MIN_Y, y - halfH),
    yMax: Math.min(GUARD_MAX_Y, y + halfH),
  }
}

const byDistance = (stones: readonly Stone[]) =>
  [...stones].sort((a, b) => distanceToButton(a.pos) - distanceToButton(b.pos))

/** A sensible stone to target: the opponent's shot stone, or for a raise our own front stone. */
export const defaultStone = (kind: GoalKind, state: GameState, team: Team): string | undefined => {
  const ranked = byDistance(state.stones)
  if (kind === 'raise') {
    const ours = ranked.filter((s) => s.team === team)
    return (ours.find((s) => !isInHouse(s)) ?? ours[0] ?? ranked[0])?.id
  }
  return (ranked.find((s) => s.team === otherTeam(team)) ?? ranked[0])?.id
}

/** A spot that fits the kind when the user hasn't chosen one. */
const defaultSpot = (kind: GoalKind, target: Stone | undefined): Vec2 | undefined => {
  switch (kind) {
    case 'draw':
    case 'raise':
      return { x: 0, y: 0 }
    case 'guard':
      return GUARD_SPOTS.center
    case 'hitRoll':
      // Roll toward the center line, a little behind the hit.
      return target
        ? { x: target.pos.x - Math.sign(target.pos.x || 1) * 0.6, y: target.pos.y + 0.2 }
        : undefined
    default:
      return undefined
  }
}

/**
 * Fills in what the spec leaves open, and drops references to stones that are no
 * longer on the sheet. The result is what the planner will actually use.
 */
export const resolveGoal = (spec: GoalSpec, state: GameState, team: Team): GoalSpec => {
  const info = GOAL_KINDS[spec.kind]
  const ids = new Set(state.stones.map((s) => s.id))
  const stoneId = info.needsStone
    ? spec.stoneId && ids.has(spec.stoneId)
      ? spec.stoneId
      : defaultStone(spec.kind, state, team)
    : undefined
  const target = state.stones.find((s) => s.id === stoneId)
  return {
    kind: spec.kind,
    spot: info.usesSpot ? (spec.spot ?? defaultSpot(spec.kind, target)) : undefined,
    stoneId,
    points: spec.kind === 'lie' ? (spec.points ?? 1) : undefined,
    protect: spec.protect.filter((id) => ids.has(id) && id !== stoneId),
  }
}

/** Why the goal can't be planned yet, or null if it can. */
export const goalProblem = (spec: GoalSpec, state: GameState, team: Team): string | null => {
  const g = resolveGoal(spec, state, team)
  if (GOAL_KINDS[g.kind].needsStone && !g.stoneId) return 'Place a stone to target first.'
  if (GOAL_KINDS[g.kind].usesSpot && !g.spot) return 'Click the ice to choose a spot.'
  return null
}

export const toEngineGoal = (spec: GoalSpec, state: GameState, team: Team): Goal => {
  const g = resolveGoal(spec, state, team)
  const target = state.stones.find((s) => s.id === g.stoneId)
  const shooterSpot = (to: Vec2): Term => ({
    kind: 'drawTo',
    target: to,
    tolerance: SHOOTER_TOLERANCE,
    weight: SHOOTER_WEIGHT,
  })
  let terms: Term[]
  switch (g.kind) {
    case 'draw':
      terms = [{ kind: 'drawTo', target: g.spot!, tolerance: DRAW_TOLERANCE }]
      break
    case 'guard':
      terms = [{ kind: 'inRegion', region: guardRegion(g.spot!) }]
      break
    case 'takeout':
      terms = [{ kind: 'remove', id: g.stoneId! }]
      break
    case 'hitStay':
      terms = [{ kind: 'remove', id: g.stoneId! }, shooterSpot(target!.pos)]
      break
    case 'hitRoll':
      terms = [{ kind: 'remove', id: g.stoneId! }, shooterSpot(g.spot!)]
      break
    case 'peel':
      terms = [
        { kind: 'remove', id: g.stoneId! },
        { kind: 'thrownOut', weight: SHOOTER_WEIGHT },
      ]
      break
    case 'raise':
      terms = [{ kind: 'moveTo', id: g.stoneId!, target: g.spot!, tolerance: DRAW_TOLERANCE }]
      break
    case 'lie':
      terms = [{ kind: 'score', team, points: g.points! }]
      break
  }
  for (const id of g.protect) terms.push({ kind: 'keep', id })
  return { label: GOAL_KINDS[g.kind].label, terms }
}
