/** Setup mode: place stones, load a preset or a random realistic position. */
import { STONES_PER_TEAM } from '@curling/engine'
import { PRESETS } from '../state/presets.ts'
import { randomPosition } from '../state/randomize.ts'
import { DEFAULT_GOAL } from '../state/goal.ts'
import { useApp } from '../state/store.ts'
import { TEAM_DOT, TEAM_LABEL } from './names.ts'
import { Segmented } from './ui.tsx'

export function SetupPanel() {
  const position = useApp((s) => s.position)
  const team = useApp((s) => s.team)
  const goal = useApp((s) => s.goal)
  const placeTeam = useApp((s) => s.placeTeam)
  const setPlaceTeam = useApp((s) => s.setPlaceTeam)
  const load = useApp((s) => s.load)
  const selectedId = useApp((s) => s.selectedId)
  const removeStone = useApp((s) => s.removeStone)

  const count = (t: 'red' | 'yellow') => position.stones.filter((s) => s.team === t).length

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-xs text-slate-500">Stones to place</p>
        <Segmented
          options={(['red', 'yellow'] as const).map((t) => [
            t,
            <span key={t} className="inline-flex items-center gap-1.5">
              <span className={`size-2.5 rounded-full ${TEAM_DOT[t]}`} />
              {TEAM_LABEL[t]}
              <span className="text-xs text-slate-400 tabular-nums">
                {count(t)}/{STONES_PER_TEAM}
              </span>
            </span>,
          ])}
          value={placeTeam}
          onChange={setPlaceTeam}
        />
      </div>

      <ul className="space-y-1 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <li>Click the ice to place a stone</li>
        <li>Drag a stone to move it</li>
        <li>
          Right-click a stone, or select it and press <kbd>Delete</kbd>, to remove it
        </li>
      </ul>

      <div className="flex gap-2">
        <button
          className="flex-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
          onClick={() => load(randomPosition(team), team, { ...DEFAULT_GOAL, kind: goal.kind })}
          title="A random position drawn from where stones lie in real games"
        >
          Randomize <kbd className="ml-1 text-xs text-slate-400">R</kbd>
        </button>
        <button
          className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          onClick={() => selectedId && removeStone(selectedId)}
          disabled={!selectedId}
        >
          Remove
        </button>
        <button
          className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          onClick={() => load({ stones: [] }, team, goal)}
          disabled={position.stones.length === 0}
        >
          Clear
        </button>
      </div>
      <p className="text-[11px] leading-snug text-slate-400">
        Random positions follow where stones actually lie in elite games (CurlIT data, CSAS 2026).
      </p>

      <div className="space-y-1.5">
        <p className="text-xs text-slate-500">Situations</p>
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.name}
              className="rounded-md border border-slate-200 px-2.5 py-2 text-left hover:bg-slate-50"
              onClick={() => load(p.state, p.team, p.goal)}
            >
              <span className="block text-sm font-medium text-slate-700">{p.name}</span>
              <span className="block text-[11px] leading-snug text-slate-500">{p.description}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
