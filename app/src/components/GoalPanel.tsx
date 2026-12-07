/**
 * Plan mode: say what the shot should do, then compare the suggestions and see
 * how forgiving the chosen one is. The search itself is started from the pinned
 * action bar (ActionBar), which shares this state through usePlan.
 */
import type { Candidate, Shot } from '@curling/engine'
import {
  ArrowUpFromDot,
  ChevronDown,
  CircleDot,
  Crosshair,
  Info,
  RotateCcw,
  RotateCw,
  Shield,
  ShieldCheck,
  Target,
  Trophy,
  Undo2,
  Wind,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { GOAL_KINDS, GUARD_SPOTS, resolveGoal, type GoalKind } from '../state/goal.ts'
import { shownPosition, useApp } from '../state/store.ts'
import { ForgivenessChart } from './ForgivenessChart.tsx'
import { stoneName } from './names.ts'
import { usePlan } from './usePlan.ts'
import { Section, Segmented, Skeleton, Switch, Tooltip } from './ui.tsx'

const GOALS: { kind: GoalKind; icon: LucideIcon; short: string; tip: string }[] = [
  { kind: 'draw', icon: Target, short: 'Draw', tip: 'Stop the stone on a spot you click.' },
  {
    kind: 'guard',
    icon: Shield,
    short: 'Guard',
    tip: 'Park a stone in front of the house to protect it.',
  },
  { kind: 'takeout', icon: Zap, short: 'Take out', tip: 'Knock a stone out of play.' },
  {
    kind: 'hitStay',
    icon: CircleDot,
    short: 'Hit & stay',
    tip: 'Remove a stone and stop where it was.',
  },
  {
    kind: 'hitRoll',
    icon: Undo2,
    short: 'Hit & roll',
    tip: 'Remove a stone and roll the shooter to a spot.',
  },
  { kind: 'peel', icon: Wind, short: 'Peel', tip: 'Remove a stone, and the shooter goes out too.' },
  {
    kind: 'raise',
    icon: ArrowUpFromDot,
    short: 'Raise',
    tip: 'Push one of your stones to a spot.',
  },
  {
    kind: 'lie',
    icon: Trophy,
    short: 'Lie n',
    tip: 'Be lying shot (or two, or three) after the throw.',
  },
]

const aimLabel = (rad: number) => {
  const d = (rad * 180) / Math.PI
  return `${Math.abs(d).toFixed(2)}° ${d < 0 ? 'left' : 'right'}`
}

export function GoalPanel() {
  const team = useApp((s) => s.team)
  const goal = useApp((s) => s.goal)
  const setGoal = useApp((s) => s.setGoal)
  const setHoverShot = useApp((s) => s.setHoverShot)
  const shown = useApp(shownPosition)
  const plan = usePlan()
  const [advanced, setAdvanced] = useState(false)

  const resolved = useMemo(() => resolveGoal(goal, shown, team), [goal, shown, team])
  const info = GOAL_KINDS[goal.kind]

  // A new kind starts from its own default spot; the target stone and protected stones carry over.
  const setKind = (kind: GoalKind) =>
    setGoal({ kind, stoneId: goal.stoneId, points: goal.points, protect: goal.protect })

  return (
    <div className="fade-in space-y-6">
      <Section title="Goal">
        <div className="grid grid-cols-4 gap-1.5">
          {GOALS.map(({ kind, icon: Icon, short, tip }) => {
            const active = goal.kind === kind
            return (
              <Tooltip key={kind} content={tip}>
                <button
                  onClick={() => setKind(kind)}
                  disabled={plan.running}
                  aria-pressed={active}
                  className={`group flex flex-col items-center gap-1.5 rounded-lg px-1 py-2.5 text-[11px] font-medium transition-all duration-150 active:scale-[0.97] disabled:opacity-50 ${
                    active
                      ? 'bg-blue-500/15 text-blue-200 ring-1 ring-blue-400/50 shadow-[0_0_20px_-6px_rgba(59,130,246,0.8)]'
                      : 'bg-white/[0.03] text-slate-400 ring-1 ring-white/[0.06] hover:-translate-y-px hover:bg-white/[0.07] hover:text-slate-100 hover:ring-white/15 hover:shadow-lg'
                  }`}
                >
                  <Icon
                    className={`size-4 transition-colors ${active ? 'text-blue-300' : 'text-slate-500 group-hover:text-slate-200'}`}
                    strokeWidth={2}
                  />
                  {short}
                </button>
              </Tooltip>
            )
          })}
        </div>

        <div className="space-y-3 rounded-xl bg-white/[0.03] p-3.5 ring-1 ring-white/[0.06]">
          <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-400">
            <Crosshair className="mt-0.5 size-3.5 shrink-0 text-slate-500" />
            {info.hint}
          </p>

          {goal.kind === 'guard' && (
            <Segmented
              size="sm"
              options={(Object.keys(GUARD_SPOTS) as (keyof typeof GUARD_SPOTS)[]).map((k) => ({
                value: k,
                label: k[0]!.toUpperCase() + k.slice(1),
              }))}
              value={
                (Object.entries(GUARD_SPOTS).find(
                  ([, p]) => p.x === resolved.spot?.x && p.y === resolved.spot?.y,
                )?.[0] ?? '') as keyof typeof GUARD_SPOTS
              }
              onChange={(k) => setGoal({ ...goal, spot: GUARD_SPOTS[k] })}
            />
          )}
          {goal.kind === 'lie' && (
            <Segmented
              size="sm"
              options={[
                { value: '1', label: 'Shot' },
                { value: '2', label: 'Two' },
                { value: '3', label: 'Three' },
              ]}
              value={String(goal.points ?? 1)}
              onChange={(v) => setGoal({ ...goal, points: Number(v) })}
            />
          )}

          <dl className="space-y-2 text-xs">
            {info.needsStone && (
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Target</dt>
                <dd>
                  {resolved.stoneId ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-orange-500/15 px-2 py-0.5 font-medium text-orange-200 ring-1 ring-orange-400/30">
                      <span className="size-1.5 rounded-full bg-orange-400 shadow-[0_0_6px_rgba(251,146,60,0.9)]" />
                      {stoneName(resolved.stoneId)}
                    </span>
                  ) : (
                    <span className="text-slate-500">none</span>
                  )}
                </dd>
              </div>
            )}
            <div className="flex items-start justify-between gap-3">
              <dt className="flex items-center gap-1 pt-0.5 text-slate-500">
                Protected
                <Tooltip content="Stones that must not move. Shift-click a stone on the sheet to add or remove it.">
                  <Info className="size-3 cursor-help text-slate-600" />
                </Tooltip>
              </dt>
              <dd className="flex flex-wrap justify-end gap-1">
                {resolved.protect.length === 0 ? (
                  <span className="pt-0.5 text-slate-600">shift-click a stone</span>
                ) : (
                  resolved.protect.map((id) => (
                    <button
                      key={id}
                      className="group inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-200 ring-1 ring-emerald-400/30 transition hover:bg-emerald-500/25"
                      onClick={() =>
                        setGoal({ ...goal, protect: goal.protect.filter((p) => p !== id) })
                      }
                      aria-label={`Stop protecting ${stoneName(id)}`}
                    >
                      <ShieldCheck className="size-3" />
                      {stoneName(id)}
                      <X className="size-3 opacity-50 group-hover:opacity-100" />
                    </button>
                  ))
                )}
              </dd>
            </div>
          </dl>
        </div>

        <div>
          <button
            onClick={() => setAdvanced((a) => !a)}
            className="flex w-full items-center justify-between rounded-md py-1 text-xs font-medium text-slate-500 transition hover:text-slate-300"
            aria-expanded={advanced}
          >
            Search settings
            <ChevronDown
              className={`size-4 transition-transform duration-200 ${advanced ? 'rotate-180' : ''}`}
            />
          </button>
          {advanced && (
            <div className="fade-in pt-2">
              <Switch
                checked={plan.robust}
                onChange={plan.setRobust}
                disabled={plan.running}
                label="Allow for release error"
                description="Rank shots by how often they still work when the throw is ±1% off in weight and ±0.1° in line."
              />
            </div>
          )}
        </div>
      </Section>

      {(plan.running || plan.candidates || plan.error) && (
        <div data-tour="candidates">
          <Section
            title="Suggested shots"
            aside={
              plan.result && (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {plan.result.simulations.toLocaleString()} sims ·{' '}
                  {(plan.result.elapsedMs / 1000).toFixed(1)} s
                </span>
              )
            }
          >
            {plan.error && <p className="text-xs text-rose-300">{plan.error}</p>}
            {plan.running && (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-[62px]" />
                ))}
              </div>
            )}
            {plan.candidates && (
              <ul className="space-y-2" onMouseLeave={() => setHoverShot(null)}>
                {plan.candidates.map((c, i) => (
                  <li key={i} className="space-y-2">
                    <CandidateCard
                      c={c}
                      rank={i}
                      selected={plan.chosen === i}
                      onClick={() => plan.pick(c, i)}
                      onHover={setHoverShot}
                    />
                    {plan.chosen === i && plan.forgiveness.state === 'done' && (
                      <div
                        className="fade-in"
                        // Bring the chart into view above the pinned action bar.
                        ref={(el) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
                      >
                        <ForgivenessChart
                          map={plan.forgiveness.map}
                          successProbability={c.robust?.successProbability}
                        />
                      </div>
                    )}
                    {plan.chosen === i && plan.forgiveness.state === 'running' && (
                      <Skeleton className="h-[290px]" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </div>
  )
}

/** Green for likely, amber for a coin flip, red for unlikely. */
const meterColor = (p: number) =>
  p >= 0.75
    ? 'from-emerald-400 to-teal-300'
    : p >= 0.4
      ? 'from-amber-400 to-yellow-300'
      : 'from-rose-500 to-orange-400'

function CandidateCard({
  c,
  rank,
  selected,
  onClick,
  onHover,
}: {
  c: Candidate
  rank: number
  selected: boolean
  onClick: () => void
  onHover: (shot: Shot | null) => void
}) {
  const p = c.robust?.successProbability
  const Turn = c.shot.turn === 'cw' ? RotateCw : RotateCcw
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => onHover(c.shot)}
      onFocus={() => onHover(c.shot)}
      onBlur={() => onHover(null)}
      aria-pressed={selected}
      className={`group relative w-full overflow-hidden rounded-xl p-3 text-left transition-all duration-150 active:scale-[0.99] ${
        selected
          ? 'bg-blue-500/[0.12] ring-1 ring-blue-400/60 shadow-[0_0_28px_-8px_rgba(59,130,246,0.9)]'
          : 'bg-white/[0.03] ring-1 ring-white/[0.07] hover:-translate-y-px hover:bg-white/[0.06] hover:ring-white/15 hover:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)]'
      }`}
    >
      <div className="flex items-center gap-3">
        <span
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 transition ${
            selected
              ? 'bg-blue-500/20 text-blue-200 ring-blue-400/40'
              : 'bg-white/[0.05] text-slate-300 ring-white/10 group-hover:text-white'
          }`}
        >
          <Turn className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-medium text-slate-100">
            <span className="truncate">{c.weight[0]!.toUpperCase() + c.weight.slice(1)}</span>
            {rank === 0 && (
              <span className="rounded bg-blue-500/20 px-1.5 py-px text-[10px] font-semibold tracking-wide text-blue-200 uppercase ring-1 ring-blue-400/30">
                Best
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-xs text-slate-400 tabular-nums">
            {c.shot.turn === 'cw' ? 'Clockwise' : 'Counter'} · {c.shot.speed.toFixed(2)} m/s ·{' '}
            {aimLabel(c.shot.angle)}
            {c.hogToHog !== null && ` · ${c.hogToHog.toFixed(1)} s`}
          </span>
        </span>
        <span className="text-right">
          {p !== undefined ? (
            <Tooltip content="How often this shot still works when the throw is a little off (±1% weight, ±0.1° line).">
              <span className="block text-lg leading-none font-semibold text-white tabular-nums">
                {Math.round(p * 100)}
                <span className="text-xs text-slate-400">%</span>
              </span>
            </Tooltip>
          ) : (
            <span
              className={`text-xs font-medium ${c.success ? 'text-emerald-300' : 'text-slate-500'}`}
            >
              {c.success ? 'makes it' : `loss ${c.loss.toFixed(2)}`}
            </span>
          )}
        </span>
      </div>
      {p !== undefined && (
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${meterColor(p)} transition-[width] duration-500`}
            style={{ width: `${Math.max(3, p * 100)}%` }}
          />
        </div>
      )}
    </button>
  )
}
