/**
 * The bottom of the side panel, always in view: the score as the end stands
 * and the main action for the current tab.
 */
import { score } from '@curling/engine'
import { Play, Search, Shuffle, Sparkles, X } from 'lucide-react'
import { DEFAULT_GOAL } from '../state/goal.ts'
import { randomPosition } from '../state/randomize.ts'
import { shownPosition, useApp } from '../state/store.ts'
import { stoneName, TEAM_LABEL } from './names.ts'
import { usePlan } from './usePlan.ts'
import { Button, Progress, Tooltip } from './ui.tsx'

const REMOVAL = { side: 'hit the side line', back: 'went through the back', hog: 'was hogged' }
const GLOW = {
  red: 'bg-team-red shadow-[0_0_10px_rgba(224,72,72,0.9)]',
  yellow: 'bg-team-yellow shadow-[0_0_10px_rgba(242,201,76,0.9)]',
}

function Score() {
  const position = useApp(shownPosition)
  const last = useApp((s) => s.lastResult)
  const replaying = useApp((s) => s.playback !== null && s.playback.t < s.playback.result.duration)
  const now = score(position)
  const summary =
    last && !replaying
      ? [
          `${last.duration.toFixed(1)} s, ${last.collisions.length} hit${last.collisions.length === 1 ? '' : 's'}`,
          ...last.removed.map(
            (r) =>
              `${r.id === last.thrownId ? 'the shooter' : stoneName(r.id)} ${REMOVAL[r.reason]}`,
          ),
        ].join(' · ')
      : null
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`size-2.5 shrink-0 rounded-full ${now.team ? GLOW[now.team] : 'bg-slate-600'}`}
      />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-100">
          {now.team ? `${TEAM_LABEL[now.team]} lies ${now.points}` : 'Nothing in the house'}
        </p>
        {summary && (
          <Tooltip content={`Last throw: ${summary}`}>
            <p className="truncate text-[11px] text-slate-500">Last throw: {summary}</p>
          </Tooltip>
        )}
      </div>
    </div>
  )
}

export function ActionBar() {
  const mode = useApp((s) => s.mode)
  const team = useApp((s) => s.team)
  const goal = useApp((s) => s.goal)
  const load = useApp((s) => s.load)
  const throwShot = useApp((s) => s.throwShot)
  const playing = useApp((s) => s.playback?.playing ?? false)
  const plan = usePlan()

  let action
  if (mode === 'setup') {
    action = (
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        icon={<Shuffle className="size-4" />}
        kbd="R"
        onClick={() => load(randomPosition(team), team, { ...DEFAULT_GOAL, kind: goal.kind })}
      >
        Random position
      </Button>
    )
  } else if (mode === 'plan' && plan.running) {
    action = (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5 animate-pulse text-sky-300" />
            Searching speeds, lines and turns…
          </span>
          <span className="tabular-nums">{Math.round(plan.progress * 100)}%</span>
        </div>
        <Progress value={plan.progress} />
        <Button
          size="md"
          className="w-full"
          icon={<X className="size-4" />}
          kbd="Esc"
          onClick={plan.cancel}
          data-action="cancel"
        >
          Cancel
        </Button>
      </div>
    )
  } else if (mode === 'plan' && plan.chosen !== null) {
    action = (
      <div className="flex gap-2">
        <Button
          size="lg"
          className="shrink-0"
          icon={<Search className="size-4" />}
          onClick={plan.run}
          data-action="solve"
        >
          Again
        </Button>
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          icon={<Play className="size-4 fill-current" />}
          kbd="Space"
          onClick={throwShot}
          disabled={playing}
        >
          Throw it
        </Button>
      </div>
    )
  } else if (mode === 'plan') {
    action = (
      <Tooltip content={plan.problem ?? 'Search every speed, line and turn for this goal.'}>
        <span className="block">
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            icon={<Search className="size-4" />}
            kbd="Enter"
            onClick={plan.run}
            disabled={plan.problem !== null}
            data-action="solve"
          >
            Find the shot
          </Button>
        </span>
      </Tooltip>
    )
  } else {
    action = (
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        icon={<Play className="size-4 fill-current" />}
        kbd="Space"
        onClick={throwShot}
        disabled={playing}
      >
        Throw
      </Button>
    )
  }

  return (
    <div
      data-tour="action"
      className="space-y-3 border-t border-white/[0.06] bg-[#0d1423]/95 px-5 pt-4 pb-5 backdrop-blur"
    >
      <Score />
      {action}
    </div>
  )
}
