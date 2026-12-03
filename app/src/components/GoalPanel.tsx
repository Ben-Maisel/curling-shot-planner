/**
 * Plan mode: say what the shot should do, find it, compare the suggestions,
 * and see how forgiving the chosen one is.
 */
import type { Candidate, Shot } from '@curling/engine'
import { useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  GOAL_KINDS,
  GUARD_SPOTS,
  goalProblem,
  resolveGoal,
  toEngineGoal,
  type GoalKind,
} from '../state/goal.ts'
import { shownPosition, useApp } from '../state/store.ts'
import { useForgiveness } from '../solver/useForgiveness.ts'
import { useSolver } from '../solver/useSolver.ts'
import { ForgivenessChart } from './ForgivenessChart.tsx'
import { stoneName } from './names.ts'
import { Segmented } from './ui.tsx'

const KIND_ORDER: GoalKind[] = [
  'draw',
  'guard',
  'takeout',
  'hitStay',
  'hitRoll',
  'peel',
  'raise',
  'lie',
]

const aimLabel = (rad: number) => {
  const d = (rad * 180) / Math.PI
  return `${Math.abs(d).toFixed(2)}° ${d < 0 ? 'left' : 'right'}`
}

export function GoalPanel() {
  const position = useApp((s) => s.position)
  const team = useApp((s) => s.team)
  const goal = useApp((s) => s.goal)
  const setGoal = useApp((s) => s.setGoal)
  const loadShot = useApp((s) => s.loadShot)
  const setHoverShot = useApp((s) => s.setHoverShot)
  const throwShot = useApp((s) => s.throwShot)
  const busy = useApp((s) => s.playback?.playing ?? false)
  const shown = useApp(shownPosition)

  const { status, solve, cancel } = useSolver()
  const forgiveness = useForgiveness()
  const [robust, setRobust] = useState(true)
  const [picked, setPicked] = useState<number | null>(null)
  const [solvedFor, setSolvedFor] = useState<unknown[] | null>(null)

  // Describe the goal against what's on screen; a search always uses the committed position.
  const resolved = useMemo(() => resolveGoal(goal, shown, team), [goal, shown, team])
  const problem =
    shown !== position ? 'Wait for the replay to finish.' : goalProblem(goal, position, team)
  const info = GOAL_KINDS[goal.kind]
  const running = status.state === 'running'
  const fresh =
    status.state === 'done' &&
    solvedFor !== null &&
    solvedFor[0] === position &&
    solvedFor[1] === team &&
    solvedFor[2] === goal

  // Suggestions for an older position or goal no longer apply.
  const chosen = fresh ? picked : null

  const run = () => {
    setPicked(null)
    forgiveness.reset()
    setSolvedFor([position, team, goal])
    solve(
      { state: position, team, goal: toEngineGoal(goal, position, team) },
      { noise: robust ? undefined : null },
    )
  }

  const pick = (c: Candidate, i: number) => {
    setPicked(i)
    loadShot(c.shot)
    forgiveness.compute({ state: position, team, goal: toEngineGoal(goal, position, team) }, c.shot)
  }

  // A new kind starts from its own default spot; the target stone and protected stones carry over.
  const setKind = (kind: GoalKind) =>
    setGoal({ kind, stoneId: goal.stoneId, points: goal.points, protect: goal.protect })

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-1">
        {KIND_ORDER.map((k) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            disabled={running}
            className={`rounded-md border px-1.5 py-1.5 text-xs leading-tight transition ${
              goal.kind === k
                ? 'border-house-blue bg-blue-50 font-medium text-house-blue'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {GOAL_KINDS[k].label}
          </button>
        ))}
      </div>

      <div className="space-y-2 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <p>{info.hint}</p>
        {goal.kind === 'guard' && (
          <div className="flex gap-1">
            {(Object.keys(GUARD_SPOTS) as (keyof typeof GUARD_SPOTS)[]).map((k) => (
              <button
                key={k}
                className="flex-1 rounded border border-slate-200 bg-white px-2 py-1 capitalize hover:bg-slate-100"
                onClick={() => setGoal({ ...goal, spot: GUARD_SPOTS[k] })}
              >
                {k}
              </button>
            ))}
          </div>
        )}
        {goal.kind === 'lie' && (
          <Segmented
            options={[
              ['1', 'Shot'],
              ['2', 'Two'],
              ['3', 'Three'],
            ]}
            value={String(goal.points ?? 1)}
            onChange={(v) => setGoal({ ...goal, points: Number(v) })}
          />
        )}
        {info.needsStone && (
          <p>
            Target:{' '}
            <span className="font-medium text-orange-600">
              {resolved.stoneId ? stoneName(resolved.stoneId) : 'none'}
            </span>
          </p>
        )}
        <p>
          Protected:{' '}
          {resolved.protect.length === 0 ? (
            <span className="text-slate-400">none (shift-click a stone)</span>
          ) : (
            resolved.protect.map((id) => (
              <button
                key={id}
                className="mr-1 rounded bg-green-100 px-1.5 py-0.5 text-green-800 hover:bg-green-200"
                onClick={() => setGoal({ ...goal, protect: goal.protect.filter((p) => p !== id) })}
                title="Stop protecting"
              >
                {stoneName(id)} ×
              </button>
            ))
          )}
        </p>
      </div>

      <label className="flex items-start gap-2 text-xs text-slate-500">
        <input
          type="checkbox"
          className="mt-0.5 accent-house-blue"
          checked={robust}
          onChange={(e) => setRobust(e.target.checked)}
          disabled={running}
        />
        <span>Allow for release error (±1% speed, ±0.1° aim) and rank by how often shots work</span>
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
            data-action="cancel"
          >
            Cancel <kbd className="ml-1 text-xs text-slate-400">Esc</kbd>
          </button>
        </div>
      ) : (
        <button
          className="w-full rounded-md bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          onClick={run}
          disabled={problem !== null}
          title={problem ?? undefined}
          data-action="solve"
        >
          Find the shot <kbd className="ml-1 text-xs text-slate-400">Enter</kbd>
        </button>
      )}
      {problem && <p className="text-xs text-slate-400">{problem}</p>}
      {status.state === 'error' && <p className="text-xs text-red-600">{status.message}</p>}

      {fresh && status.state === 'done' && (
        <div className="space-y-2">
          <ul className="space-y-1.5" onMouseLeave={() => setHoverShot(null)}>
            {status.result.candidates.map((c, i) => (
              <li key={i}>
                <CandidateCard
                  c={c}
                  selected={chosen === i}
                  onClick={() => pick(c, i)}
                  onHover={(shot) => setHoverShot(shot)}
                />
              </li>
            ))}
          </ul>
          <p className="text-right text-xs text-slate-400">
            {status.result.simulations.toLocaleString()} simulations ·{' '}
            {(status.result.elapsedMs / 1000).toFixed(1)} s
          </p>
          {chosen !== null && (
            <button
              className="w-full rounded-md bg-house-blue px-3 py-2 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50"
              onClick={throwShot}
              disabled={busy}
            >
              Throw it <kbd className="ml-1 text-xs text-blue-200">Space</kbd>
            </button>
          )}
        </div>
      )}

      {fresh && forgiveness.status.state !== 'idle' && (
        <BesideSheet>
          {forgiveness.status.state === 'done' ? (
            <ForgivenessChart map={forgiveness.status.map} />
          ) : forgiveness.status.state === 'running' ? (
            <p className="text-xs text-slate-400">Mapping how forgiving this shot is…</p>
          ) : null}
        </BesideSheet>
      )}
    </div>
  )
}

/**
 * On wide screens, shows its content on a card in the empty area beside the
 * sheet (the #sheet-overlay element in App); on narrower ones, inline.
 */
function BesideSheet({ children }: { children: ReactNode }) {
  // The map appears only after a click, long after App has rendered this element.
  const target = document.getElementById('sheet-overlay')
  return (
    <>
      <div className="xl:hidden">{children}</div>
      {target &&
        createPortal(
          <div className="pointer-events-auto hidden w-[272px] rounded-lg bg-white/95 p-3 shadow-lg ring-1 ring-slate-900/5 xl:block">
            {children}
          </div>,
          target,
        )}
    </>
  )
}

function CandidateCard({
  c,
  selected,
  onClick,
  onHover,
}: {
  c: Candidate
  selected: boolean
  onClick: () => void
  onHover: (shot: Shot | null) => void
}) {
  const p = c.robust?.successProbability
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => onHover(c.shot)}
      onFocus={() => onHover(c.shot)}
      onBlur={() => onHover(null)}
      className={`flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition ${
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
