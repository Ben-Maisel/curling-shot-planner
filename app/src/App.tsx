import {
  distanceToButton,
  isInHouse,
  restingStone,
  score,
  vec,
  type GameState,
} from '@curling/engine'
import { SheetCanvas } from './components/SheetCanvas.tsx'

// A fixed demo position until stone placement lands in Phase 6.
const DEMO_STATE: GameState = {
  stones: [
    restingStone('r1', 'red', vec(0.25, 0.35)),
    restingStone('r2', 'red', vec(-0.9, -0.6)),
    restingStone('r3', 'red', vec(0.3, -3.2)),
    restingStone('y1', 'yellow', vec(-0.15, -0.55)),
    restingStone('y2', 'yellow', vec(1.1, 1.0)),
    restingStone('y3', 'yellow', vec(-0.6, -4.1)),
  ],
}

const TEAM_LABEL = { red: 'Red', yellow: 'Yellow' } as const
const TEAM_DOT = { red: 'bg-team-red', yellow: 'bg-team-yellow' } as const

export default function App() {
  const state = DEMO_STATE
  const current = score(state)
  const ranked = [...state.stones].sort((a, b) => distanceToButton(a.pos) - distanceToButton(b.pos))

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <h1 className="text-lg font-semibold tracking-tight">Curling Shot Planner</h1>
        <span className="text-xs text-slate-400">Phase 1 · sheet & stone model</span>
      </header>

      <div className="flex min-h-0 flex-1">
        <section className="min-w-0 flex-1 bg-slate-800">
          <SheetCanvas state={state} />
        </section>

        <aside className="w-72 shrink-0 space-y-6 overflow-y-auto border-l border-slate-200 bg-white p-5">
          <div>
            <h2 className="text-xs font-medium tracking-wider text-slate-400 uppercase">
              Score if the end ended now
            </h2>
            <p className="mt-1 text-2xl font-semibold">
              {current.team ? (
                <>
                  {TEAM_LABEL[current.team]} {current.points}
                </>
              ) : (
                'Blank end'
              )}
            </p>
          </div>

          <div>
            <h2 className="text-xs font-medium tracking-wider text-slate-400 uppercase">
              Stones by distance to button
            </h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {ranked.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className={`size-3 rounded-full ${TEAM_DOT[s.team]}`} />
                  <span className="flex-1">{TEAM_LABEL[s.team]}</span>
                  <span className="text-slate-500 tabular-nums">
                    {distanceToButton(s.pos).toFixed(2)} m
                  </span>
                  <span className="w-12 text-right text-xs text-slate-400">
                    {isInHouse(s) ? 'house' : 'guard'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  )
}
