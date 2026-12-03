/**
 * "Plan a shot": pick a goal, run the optimizer in the background, and load a
 * suggested shot into the throw controls. Goals are chosen from a list here;
 * clicking targets on the sheet comes with the full goal mode (Phase 6).
 */
import {
  distanceToButton,
  drawGoal,
  guardGoal,
  isInHouse,
  otherTeam,
  raiseGoal,
  scoreGoal,
  takeoutGoal,
  type Candidate,
  type GameState,
  type Goal,
  type Shot,
  type Stone,
  type Team,
} from '@curling/engine'
import { useState } from 'react'
import { useSolver } from '../solver/useSolver.ts'

const GOALS = {
  draw: 'Draw to the button',
  'guard-center': 'Center guard',
  'guard-left': 'Corner guard, left',
  'guard-right': 'Corner guard, right',
  takeout: 'Take out a stone',
  'hit-stay': 'Hit and stay',
  peel: 'Peel (both stones out)',
  raise: 'Raise a stone to the button',
  'lie-1': 'Lie shot',
  'lie-2': 'Lie two',
} as const
type GoalKind = keyof typeof GOALS

const NEEDS_STONE: ReadonlySet<GoalKind> = new Set(['takeout', 'hit-stay', 'peel', 'raise'])
const TEAM_LABEL = { red: 'Red', yellow: 'Yellow' } as const

const byDistance = (stones: readonly Stone[]) =>
  [...stones].sort((a, b) => distanceToButton(a.pos) - distanceToButton(b.pos))

/** A sensible stone to target: the opponent's shot stone, or for a raise our own front stone. */
const defaultStone = (kind: GoalKind, state: GameState, team: Team): string | undefined => {
  const ranked = byDistance(state.stones)
  if (kind === 'raise') {
    const ours = ranked.filter((s) => s.team === team)
    return (ours.find((s) => !isInHouse(s)) ?? ours[0] ?? ranked[0])?.id
  }
  return (ranked.find((s) => s.team === otherTeam(team)) ?? ranked[0])?.id
}

const buildGoal = (kind: GoalKind, state: GameState, team: Team, stone: string): Goal => {
  switch (kind) {
    case 'draw':
      return drawGoal()
    case 'guard-center':
      return guardGoal('center')
    case 'guard-left':
      return guardGoal('left')
    case 'guard-right':
      return guardGoal('right')
    case 'takeout':
      return takeoutGoal(state, stone)
    case 'hit-stay':
      return takeoutGoal(state, stone, 'stay')
    case 'peel':
      return takeoutGoal(state, stone, 'out')
    case 'raise':
      return raiseGoal(stone)
    case 'lie-1':
      return scoreGoal(team, 1)
    case 'lie-2':
      return scoreGoal(team, 2)
  }
}

const stoneLabel = (s: Stone) =>
  `${TEAM_LABEL[s.team]} · ${distanceToButton(s.pos).toFixed(2)} m · ${isInHouse(s) ? 'house' : 'guard'}`

const aimLabel = (rad: number) => {
  const d = (rad * 180) / Math.PI
  return `${Math.abs(d).toFixed(2)}° ${d < 0 ? 'left' : 'right'}`
}

export function PlanPanel({
  state,
  team,
  disabled,
  onPick,
}: {
  state: GameState
  team: Team
  disabled: boolean
  onPick: (shot: Shot) => void
}) {
  const { status, solve, cancel } = useSolver()
  const [kind, setKind] = useState<GoalKind>('draw')
  const [stoneChoice, setStoneChoice] = useState<string | undefined>()
  const [robust, setRobust] = useState(true)
  const [picked, setPicked] = useState<number | null>(null)

  const needsStone = NEEDS_STONE.has(kind)
  // Fall back to a sensible default when nothing (or a stone no longer on the sheet) is chosen.
  const stone = state.stones.some((s) => s.id === stoneChoice)
    ? stoneChoice
    : defaultStone(kind, state, team)
  const canSolve = !disabled && (!needsStone || stone !== undefined)

  const run = () => {
    setPicked(null)
    solve(
      { state, team, goal: buildGoal(kind, state, team, stone ?? '') },
      { noise: robust ? undefined : null },
    )
  }

  const running = status.state === 'running'
  const stale =
    status.state === 'done' && (status.problem.state !== state || status.problem.team !== team)

  return (
    <div className="space-y-3">
      <select
        className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm"
        value={kind}
        onChange={(e) => setKind(e.target.value as GoalKind)}
        disabled={running}
        aria-label="Goal"
      >
        {Object.entries(GOALS).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>

      {needsStone && (
        <select
          className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm"
          value={stone ?? ''}
          onChange={(e) => setStoneChoice(e.target.value)}
          disabled={running || state.stones.length === 0}
          aria-label="Target stone"
        >
          {state.stones.length === 0 && <option value="">No stones on the sheet</option>}
          {byDistance(state.stones).map((s) => (
            <option key={s.id} value={s.id}>
              {stoneLabel(s)}
            </option>
          ))}
        </select>
      )}

      <label className="flex items-start gap-2 text-xs text-slate-500">
        <input
          type="checkbox"
          className="mt-0.5 accent-house-blue"
          checked={robust}
          onChange={(e) => setRobust(e.target.checked)}
          disabled={running}
        />
        <span>
          Allow for release error (±1% speed, ±0.1° aim) and rank shots by how often they work
        </span>
      </label>

      {running ? (
        <div className="space-y-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-house-blue transition-[width] duration-100"
              style={{ width: `${Math.round(status.progress * 100)}%` }}
            />
          </div>
          <button
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            onClick={cancel}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          className="w-full rounded-md bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          onClick={run}
          disabled={!canSolve}
        >
          Find the shot
        </button>
      )}

      {status.state === 'error' && <p className="text-xs text-red-600">{status.message}</p>}

      {status.state === 'done' && !stale && (
        <div className="space-y-2">
          <ul className="space-y-1.5">
            {status.result.candidates.map((c, i) => (
              <li key={i}>
                <CandidateCard
                  c={c}
                  selected={picked === i}
                  disabled={disabled}
                  onClick={() => {
                    setPicked(i)
                    onPick(c.shot)
                  }}
                />
              </li>
            ))}
          </ul>
          <p className="text-right text-xs text-slate-400">
            {status.result.simulations.toLocaleString()} simulations ·{' '}
            {(status.result.elapsedMs / 1000).toFixed(1)} s
          </p>
        </div>
      )}
      {stale && (
        <p className="text-xs text-slate-400">The position changed. Find the shot again.</p>
      )}
    </div>
  )
}

function CandidateCard({
  c,
  selected,
  disabled,
  onClick,
}: {
  c: Candidate
  selected: boolean
  disabled: boolean
  onClick: () => void
}) {
  const p = c.robust?.successProbability
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition disabled:opacity-50 ${
        selected ? 'border-house-blue bg-blue-50' : 'border-slate-200 hover:bg-slate-50'
      }`}
    >
      <span className="text-lg text-slate-500" aria-hidden>
        {c.shot.turn === 'cw' ? '↻' : '↺'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-700">
          {c.shot.turn === 'cw' ? 'Clockwise' : 'Counter'} · {c.weight}
        </span>
        <span className="block text-xs text-slate-500 tabular-nums">
          {c.shot.speed.toFixed(2)} m/s · {aimLabel(c.shot.angle)}
          {c.hogToHog !== null && ` · ${c.hogToHog.toFixed(1)} s`}
        </span>
      </span>
      <span className="text-right">
        {p !== undefined ? (
          <>
            <span className="block text-sm font-semibold text-slate-700 tabular-nums">
              {Math.round(p * 100)}%
            </span>
            <span className="block text-[10px] text-slate-400">success</span>
          </>
        ) : (
          <span className={`text-xs ${c.success ? 'text-emerald-600' : 'text-slate-400'}`}>
            {c.success ? 'makes it' : `loss ${c.loss.toFixed(2)}`}
          </span>
        )}
      </span>
    </button>
  )
}
