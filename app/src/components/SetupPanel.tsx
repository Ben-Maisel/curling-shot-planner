/** Setup mode: place stones, load a situation, or start from a random realistic position. */
import { RING_RADII, STONES_PER_TEAM, type GameState, type Team } from '@curling/engine'
import { Eraser, Hand, MousePointerClick, Move, Trash2 } from 'lucide-react'
import { PRESETS } from '../state/presets.ts'
import { useApp } from '../state/store.ts'
import { TEAM_LABEL } from './names.ts'
import { Button, Section, Segmented, Tooltip } from './ui.tsx'

const DOT: Record<Team, string> = { red: 'bg-team-red', yellow: 'bg-team-yellow' }

/** Pips showing how many of a team's eight stones are on the sheet. */
const Pips = ({ team, n }: { team: Team; n: number }) => (
  <span className="inline-flex gap-0.5">
    {Array.from({ length: STONES_PER_TEAM }, (_, i) => (
      <span key={i} className={`size-1.5 rounded-full ${i < n ? DOT[team] : 'bg-white/15'}`} />
    ))}
  </span>
)

/** A tiny top-down diagram of a position: the house and the stones near it. */
function Thumb({ state }: { state: GameState }) {
  const r12 = RING_RADII.twelveFoot
  return (
    <svg
      viewBox="-2.4 -2.4 4.8 6.4"
      className="h-16 w-12 shrink-0 rounded-md bg-slate-100/95 ring-1 ring-white/10"
    >
      <g transform="scale(1,-1)">
        <circle r={r12} fill="#2b6cb0" />
        <circle r={RING_RADII.eightFoot} fill="#fff" />
        <circle r={RING_RADII.fourFoot} fill="#d23f4a" />
        <circle r={RING_RADII.button} fill="#fff" />
        {state.stones.map((s) => (
          <circle
            key={s.id}
            cx={s.pos.x}
            cy={s.pos.y}
            r={0.2}
            fill={s.team === 'red' ? '#e04848' : '#f2c94c'}
            stroke="#334155"
            strokeWidth={0.05}
          />
        ))}
      </g>
    </svg>
  )
}

export function SetupPanel() {
  const position = useApp((s) => s.position)
  const team = useApp((s) => s.team)
  const goal = useApp((s) => s.goal)
  const placeTeam = useApp((s) => s.placeTeam)
  const setPlaceTeam = useApp((s) => s.setPlaceTeam)
  const load = useApp((s) => s.load)
  const selectedId = useApp((s) => s.selectedId)
  const removeStone = useApp((s) => s.removeStone)

  const count = (t: Team) => position.stones.filter((s) => s.team === t).length

  return (
    <div className="fade-in space-y-6">
      <Section title="Place stones">
        <Segmented
          options={(['red', 'yellow'] as const).map((t) => ({
            value: t,
            label: (
              <span className="inline-flex items-center gap-2">
                <span className={`size-2.5 rounded-full ${DOT[t]}`} />
                {TEAM_LABEL[t]}
                <Pips team={t} n={count(t)} />
              </span>
            ),
          }))}
          value={placeTeam}
          onChange={setPlaceTeam}
        />
        <ul className="space-y-2 text-xs text-slate-400">
          <li className="flex items-center gap-2.5">
            <MousePointerClick className="size-3.5 text-slate-500" /> Click the ice to place a stone
          </li>
          <li className="flex items-center gap-2.5">
            <Move className="size-3.5 text-slate-500" /> Drag a stone to move it
          </li>
          <li className="flex items-center gap-2.5">
            <Hand className="size-3.5 text-slate-500" /> Right-click a stone, or select it and press
            Delete, to remove it
          </li>
        </ul>
        <div className="flex gap-2">
          <Button
            size="sm"
            className="flex-1"
            icon={<Trash2 className="size-3.5" />}
            onClick={() => selectedId && removeStone(selectedId)}
            disabled={!selectedId}
          >
            Remove selected
          </Button>
          <Button
            variant="danger"
            size="sm"
            className="flex-1"
            icon={<Eraser className="size-3.5" />}
            onClick={() => load({ stones: [] }, team, goal)}
            disabled={position.stones.length === 0}
          >
            Clear sheet
          </Button>
        </div>
      </Section>

      <Section title="Situations">
        <div className="grid grid-cols-1 gap-2">
          {PRESETS.map((p) => (
            <Tooltip key={p.name} content={`Load "${p.name}" with a goal to match`} side="left">
              <button
                className="group flex items-center gap-3 rounded-xl bg-white/[0.03] p-2 pr-3 text-left ring-1 ring-white/[0.06] transition-all duration-150 hover:-translate-y-px hover:bg-white/[0.07] hover:ring-white/15 hover:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)] active:scale-[0.99]"
                onClick={() => load(p.state, p.team, p.goal)}
              >
                <Thumb state={p.state} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-100">{p.name}</span>
                  <span className="block text-xs leading-snug text-slate-400 group-hover:text-slate-300">
                    {p.description}
                  </span>
                </span>
              </button>
            </Tooltip>
          ))}
        </div>
        <p className="text-[11px] leading-snug text-slate-500">
          Random positions follow where stones actually lie in elite games (CurlIT data, CSAS 2026).
        </p>
      </Section>
    </div>
  )
}
