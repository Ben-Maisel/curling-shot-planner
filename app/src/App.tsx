import {
  deg,
  distanceToButton,
  HOUSE_RADIUS,
  isInHouse,
  restingStone,
  RING_RADII,
  score,
  shotStats,
  simulateShot,
  STONE_RADIUS,
  vec,
  type GameState,
  type Shot,
  type ShotResult,
  type ShotStats,
  type Team,
  type Turn,
} from '@curling/engine'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { PlanPanel } from './components/PlanPanel.tsx'
import { SheetCanvas } from './components/SheetCanvas.tsx'
import { pathOf, sampleFrames } from './playback.ts'
import { FULL_SHEET_VIEW, HOUSE_END_VIEW, type DrawableStone } from './render/drawSheet.ts'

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
const REMOVAL_LABEL = { side: 'hit the side line', back: 'went past the back line', hog: 'hogged' }
const RATES = [1, 2, 4, 8] as const

/** Where a shot of this weight would stop on an empty sheet, in curling terms. */
const describeWeight = (s: ShotStats): string => {
  if (s.removed === 'hog') return "won't clear the hog line"
  if (s.restY === null) return 'through the house (takeout weight)'
  const y = s.restY
  if (y < -HOUSE_RADIUS - STONE_RADIUS) return 'guard'
  if (y < -RING_RADII.fourFoot) return 'top of the house'
  if (y <= RING_RADII.fourFoot) return 'button / tee'
  return 'back of the house'
}

const stonesAtRest = (state: GameState, angles: Record<string, number>): DrawableStone[] =>
  state.stones.map((s) => ({
    id: s.id,
    team: s.team,
    x: s.pos.x,
    y: s.pos.y,
    angle: angles[s.id] ?? 0,
  }))

interface Playback {
  readonly result: ShotResult
  readonly rate: number
}

/**
 * Seconds of simulation time elapsed since `playback` started, advancing every
 * animation frame. Calls `onDone` once when the shot's duration is reached.
 */
function usePlaybackClock(playback: Playback | null, onDone: (p: Playback) => void): number {
  const [t, setT] = useState(0)
  const onDoneRef = useRef(onDone)
  useEffect(() => {
    onDoneRef.current = onDone
  })

  useEffect(() => {
    if (!playback) return
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const elapsed = ((now - start) / 1000) * playback.rate
      if (elapsed >= playback.result.duration) {
        onDoneRef.current(playback)
        return
      }
      setT(elapsed)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      setT(0)
    }
  }, [playback])
  return t
}

export default function App() {
  const [state, setState] = useState<GameState>(DEMO_STATE)
  const [angles, setAngles] = useState<Record<string, number>>({})
  const [history, setHistory] = useState<{ state: GameState; angles: Record<string, number> }[]>([])

  const [team, setTeam] = useState<Team>('red')
  const [turn, setTurn] = useState<Turn>('cw')
  const [speed, setSpeed] = useState(1.95)
  const [aimDeg, setAimDeg] = useState(-2.4)
  const [rate, setRate] = useState<(typeof RATES)[number]>(2)

  const [playback, setPlayback] = useState<Playback | null>(null)
  const [lastResult, setLastResult] = useState<ShotResult | null>(null)
  const finishPlayback = (result: ShotResult) => {
    setHistory((h) => [...h, { state, angles }])
    setState(result.final)
    setAngles(result.angles)
    setLastResult(result)
    setPlayback(null)
  }
  const t = usePlaybackClock(playback, (p) => finishPlayback(p.result))

  const shot: Shot = useMemo(() => ({ speed, angle: deg(aimDeg), turn }), [speed, aimDeg, turn])

  // How this weight plays on an empty sheet: interval time and where it would stop.
  const weight = useMemo(() => shotStats({ speed, angle: 0, turn }), [speed, turn])

  // Live preview of where this shot goes from the current position.
  const preview = useMemo(() => {
    if (playback) return undefined
    const r = simulateShot(state, shot, team, { frameInterval: 0.1 })
    return pathOf(r.frames!, r.thrownId)
  }, [state, shot, team, playback])

  const throwShot = () => {
    const result = simulateShot(state, shot, team, { frameInterval: 1 / 30 })
    setLastResult(null)
    setPlayback({ result, rate })
  }

  const undo = () => {
    const prev = history.at(-1)
    if (!prev || playback) return
    setHistory((h) => h.slice(0, -1))
    setState(prev.state)
    setAngles(prev.angles)
    setLastResult(null)
  }

  const reset = (next: GameState) => {
    setPlayback(null)
    setHistory([])
    setState(next)
    setAngles({})
    setLastResult(null)
  }

  const scene = useMemo(() => {
    if (playback) {
      const frames = playback.result.frames!
      return {
        stones: sampleFrames(frames, t),
        trail: pathOf(frames, playback.result.thrownId, t),
      }
    }
    return { stones: stonesAtRest(state, angles), preview }
  }, [playback, t, state, angles, preview])

  const current = score(state)
  const ranked = [...state.stones].sort((a, b) => distanceToButton(a.pos) - distanceToButton(b.pos))
  const busy = playback !== null

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <h1 className="text-lg font-semibold tracking-tight">Curling Shot Planner</h1>
        <span className="text-xs text-slate-400">Phase 5 · shot optimizer</span>
      </header>

      <div className="flex min-h-0 flex-1">
        <section className="w-20 shrink-0 bg-slate-800" title="Whole sheet">
          <SheetCanvas scene={scene} view={FULL_SHEET_VIEW} label="Whole sheet overview" />
        </section>
        <section className="min-w-0 flex-1 bg-slate-800">
          <SheetCanvas scene={scene} view={HOUSE_END_VIEW} label="House end of the sheet" />
        </section>

        <aside className="w-80 shrink-0 space-y-6 overflow-y-auto border-l border-slate-200 bg-white p-5">
          <Panel title="Plan a shot">
            <PlanPanel
              state={state}
              team={team}
              disabled={busy}
              onPick={(s) => {
                setTurn(s.turn)
                setSpeed(s.speed)
                setAimDeg((s.angle * 180) / Math.PI)
              }}
            />
          </Panel>

          <Panel title="Throw">
            <Segmented
              options={[
                ['red', 'Red'],
                ['yellow', 'Yellow'],
              ]}
              value={team}
              onChange={setTeam}
              disabled={busy}
            />
            <Segmented
              options={[
                ['cw', 'Clockwise ↻'],
                ['ccw', 'Counter ↺'],
              ]}
              value={turn}
              onChange={setTurn}
              disabled={busy}
            />
            <Slider
              label="Speed at hog line"
              value={speed}
              min={1.5}
              max={4.0}
              step={0.005}
              onChange={setSpeed}
              display={`${speed.toFixed(2)} m/s`}
              hint={
                weight.hogToHog !== null
                  ? `${weight.hogToHog.toFixed(1)} s hog-to-hog · ${describeWeight(weight)}`
                  : describeWeight(weight)
              }
              disabled={busy}
            />
            <Slider
              label="Aim"
              value={aimDeg}
              min={-6}
              max={6}
              step={0.01}
              onChange={setAimDeg}
              display={`${aimDeg > 0 ? '+' : ''}${aimDeg.toFixed(2)}° ${aimDeg < 0 ? 'left' : aimDeg > 0 ? 'right' : ''}`}
              disabled={busy}
            />
            <div className="flex gap-2">
              {busy ? (
                <button
                  className="flex-1 rounded-md bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
                  onClick={() => finishPlayback(playback.result)}
                >
                  Skip to end
                </button>
              ) : (
                <button
                  className="flex-1 rounded-md bg-house-blue px-3 py-2 text-sm font-medium text-white hover:brightness-110"
                  onClick={throwShot}
                >
                  Throw
                </button>
              )}
              <select
                className="rounded-md border border-slate-200 px-2 text-sm"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value) as (typeof RATES)[number])}
                aria-label="Playback speed"
              >
                {RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2 text-xs">
              <TextButton onClick={undo} disabled={busy || history.length === 0}>
                Undo
              </TextButton>
              <TextButton onClick={() => reset(DEMO_STATE)} disabled={busy}>
                Demo position
              </TextButton>
              <TextButton onClick={() => reset({ stones: [] })} disabled={busy}>
                Clear
              </TextButton>
            </div>
          </Panel>

          {lastResult && (
            <Panel title="Last shot">
              <ul className="space-y-1 text-sm text-slate-600">
                <li>
                  Stopped after {lastResult.duration.toFixed(1)} s · {lastResult.collisions.length}{' '}
                  collision
                  {lastResult.collisions.length === 1 ? '' : 's'}
                </li>
                {lastResult.removed.map((r) => (
                  <li key={r.id}>
                    {r.id === lastResult.thrownId ? 'Thrown stone' : r.id} {REMOVAL_LABEL[r.reason]}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Score if the end ended now">
            <p className="text-2xl font-semibold">
              {current.team ? `${TEAM_LABEL[current.team]} ${current.points}` : 'Blank end'}
            </p>
          </Panel>

          <Panel title="Stones by distance to button">
            <ul className="space-y-1.5 text-sm">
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
          </Panel>
        </aside>
      </div>
    </div>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <h2 className="text-xs font-medium tracking-wider text-slate-400 uppercase">{title}</h2>
      {children}
    </div>
  )
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: [T, string][]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="flex rounded-md bg-slate-100 p-0.5 text-sm">
      {options.map(([v, label]) => (
        <button
          key={v}
          disabled={disabled}
          onClick={() => onChange(v)}
          className={`flex-1 rounded px-2 py-1 transition ${
            v === value ? 'bg-white font-medium shadow-sm' : 'text-slate-500 hover:text-slate-700'
          } disabled:opacity-50`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  hint,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  display: string
  hint?: string
  disabled?: boolean
}) {
  return (
    <label className="block space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-slate-500">{label}</span>
        <span className="font-medium text-slate-700 tabular-nums">{display}</span>
      </div>
      <input
        type="range"
        className="w-full accent-house-blue"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <div className="text-right text-xs text-slate-400">{hint}</div>}
    </label>
  )
}

function TextButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
    />
  )
}
