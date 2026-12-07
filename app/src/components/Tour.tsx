/**
 * The guided demo: a short tour that drives the real app (sets up a position,
 * picks a goal, runs the search, throws the best shot) while a card explains
 * each step. Everything outside the highlighted parts is dimmed and inert, so
 * the tour can't be knocked off course; Esc or Skip ends it at any time and
 * leaves the board as it is.
 */
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { PRESETS } from '../state/presets.ts'
import { useApp } from '../state/store.ts'
import { usePlan, type Plan } from './usePlan.ts'
import { Kbd } from './ui.tsx'

const DEMO = PRESETS.find((p) => p.name === 'Crowded house')!

interface Step {
  /** `data-tour` names of the parts to highlight. */
  readonly targets: readonly string[]
  /** Where the card goes on wide screens. */
  readonly card: 'beside-panel' | 'over-panel' | 'center'
  readonly title: string
  readonly body: string
  /** Puts the app in this step's state. Returns a cleanup for any timers. */
  readonly enter?: (plan: Plan) => (() => void) | void
  /** Whether Next is available yet (for steps that wait on the app). */
  readonly ready?: (plan: Plan) => boolean
  /** Move on by itself once ready. */
  readonly autoAdvance?: boolean
  /** No going back from here: the throw has changed the position. */
  readonly noBack?: boolean
}

const app = () => useApp.getState()

/** Places the demo position's stones one at a time, so the user sees the board being set. */
function placeDemoStones() {
  const s = app()
  s.endPlayback()
  s.setMode('setup')
  s.load({ stones: [] }, DEMO.team, DEMO.goal)
  const timers = DEMO.state.stones.map((stone, i) =>
    window.setTimeout(
      () => app().commit({ stones: [...app().position.stones, stone] }),
      250 + i * 230,
    ),
  )
  return () => {
    timers.forEach(clearTimeout)
    // Skipping ahead still leaves the full position.
    if (app().position.stones.length < DEMO.state.stones.length)
      app().load(DEMO.state, DEMO.team, DEMO.goal)
  }
}

const STEPS: readonly Step[] = [
  {
    targets: ['sheet'],
    card: 'over-panel',
    title: 'Welcome! This is the sheet',
    body: 'You are looking down on the house, where the stones finish. The strip along the edge shows the whole sheet. This one-minute demo runs the app for you; just click Next.',
    enter: () => {
      const s = app()
      s.endPlayback()
      s.setMode('setup')
      s.load({ stones: [] }, DEMO.team, DEMO.goal)
    },
  },
  {
    targets: ['sheet', 'panel'],
    card: 'beside-panel',
    title: '1. Set up the stones',
    body: 'In Setup, click the ice to place a stone, drag to move one, or load a ready-made situation. Here is a typical mid-end position, with Red to throw.',
    enter: placeDemoStones,
  },
  {
    targets: ['sheet', 'panel'],
    card: 'beside-panel',
    title: '2. Say what you want',
    body: 'In Plan, pick a goal. Red wants to take out the yellow stone on the button. Click a stone to make it the target (orange ring); Shift-click any stones that must not move (green ring), like Red’s own stone beside it.',
    enter: () => {
      const s = app()
      if (s.position.stones.length < DEMO.state.stones.length)
        s.load(DEMO.state, DEMO.team, DEMO.goal)
      s.setTeam(DEMO.team)
      s.setGoal(DEMO.goal)
      s.setMode('plan')
    },
  },
  {
    targets: ['action'],
    card: 'beside-panel',
    title: '3. Find the shot',
    body: 'The planner simulates thousands of throws, every weight, line and turn, and keeps the ones that still work when the throw is a little off.',
    enter: (plan) => {
      if (!plan.candidates && !plan.running)
        document.querySelector<HTMLButtonElement>('[data-action="solve"]')?.click()
    },
    ready: (plan) => plan.candidates !== null,
    autoAdvance: true,
  },
  {
    targets: ['sheet', 'candidates'],
    card: 'beside-panel',
    title: 'Compare the suggestions',
    body: 'Each card gives the weight, turn and line, and how often the shot works if the release is slightly off. The dashed line on the sheet is the chosen shot’s path, and the chart below it shows how much room for error there is.',
    enter: (plan) => {
      const best = plan.candidates?.[0]
      if (best && plan.chosen === null) plan.pick(best, 0)
    },
    ready: (plan) => plan.candidates !== null,
  },
  {
    targets: ['sheet'],
    card: 'over-panel',
    title: '4. Throw it',
    body: 'Watch it play out. The bar under the sheet replays the throw, scrubs through it, or slows it down. Undo puts the stones back.',
    enter: () => {
      const s = app()
      if (!s.playback) s.throwShot()
    },
    noBack: true,
  },
  {
    targets: [],
    card: 'center',
    noBack: true,
    title: 'You’re ready',
    body: 'Set up any position in Setup, pick a goal in Plan, or aim by hand in Throw. Press ? at any time for help and keyboard shortcuts.',
  },
]

interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

const PAD = 6

function rectOf(name: string): Rect | null {
  const el = document.querySelector(`[data-tour="${name}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return null
  return { x: r.left - PAD, y: r.top - PAD, w: r.width + 2 * PAD, h: r.height + 2 * PAD }
}

const sameRects = (a: (Rect | null)[], b: (Rect | null)[]) =>
  a.length === b.length &&
  a.every((r, i) => {
    const s = b[i]
    return r === s || (r && s && r.x === s.x && r.y === s.y && r.w === s.w && r.h === s.h)
  })

/** Tracks the screen rectangles of the named parts, updating only when they move. */
function useRects(names: readonly string[]) {
  const [rects, setRects] = useState<(Rect | null)[]>([])
  const key = names.join(' ')
  useEffect(() => {
    let raf = 0
    let last: (Rect | null)[] = []
    const tick = () => {
      const next = key ? key.split(' ').map(rectOf) : []
      if (!sameRects(next, last)) {
        last = next
        setRects(next)
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [key])
  return rects
}

const CARD_W = 340

function cardStyle(step: Step, rects: (Rect | null)[]): CSSProperties {
  const vw = window.innerWidth
  const vh = window.innerHeight
  // Narrow screens: a sheet along the bottom.
  if (vw < 1024 || step.card === 'center')
    return vw < 1024
      ? { left: 12, right: 12, bottom: 12, margin: '0 auto', maxWidth: 440 }
      : { left: (vw - 400) / 2, top: vh * 0.32, width: 400 }

  const panel = document.querySelector('[data-tour="aside"]')?.getBoundingClientRect()
  if (step.card === 'over-panel' && panel)
    return {
      left: panel.left + (panel.width - CARD_W) / 2,
      top: Math.max(80, panel.top + panel.height * 0.28),
      width: CARD_W,
    }
  // Beside the panel, level with the last highlighted part in it.
  const anchor = rects
    .filter((r): r is Rect => r !== null && panel !== undefined && r.x >= panel.left - PAD * 2)
    .at(-1)
  const right = (panel?.left ?? vw) - 20
  const centerY = anchor ? anchor.y + Math.min(anchor.h, 260) / 2 : vh / 2
  return {
    left: right - CARD_W,
    top: Math.min(Math.max(72, centerY - 110), vh - 300),
    width: CARD_W,
  }
}

/** The demo, shown while mounted. */
export function Tour({ onClose }: { onClose: () => void }) {
  const plan = usePlan()
  const [index, setIndex] = useState(0)
  const step = STEPS[index]!
  const rects = useRects(step.targets)
  const planRef = useRef(plan)
  useLayoutEffect(() => {
    planRef.current = plan
  })

  // Run the step's action when it starts; clean up when it ends.
  useEffect(() => {
    const cleanup = STEPS[index]!.enter?.(planRef.current)
    for (const name of STEPS[index]!.targets)
      document
        .querySelector(`[data-tour="${name}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    return cleanup ?? undefined
  }, [index])

  // When the search finishes, move on to the results and pick the best one.
  const ready = step.ready?.(plan) ?? true
  const wasReady = useRef(ready)
  useEffect(() => {
    const became = ready && !wasReady.current
    wasReady.current = ready
    if (became && STEPS[index]!.autoAdvance) setIndex((i) => i + 1)
    else if (became) STEPS[index]!.enter?.(planRef.current)
  }, [ready, index])

  const last = index === STEPS.length - 1
  const close = useCallback(() => {
    // Leaving before the stones are down still leaves a position to play with.
    if (app().position.stones.length === 0) app().load(DEMO.state, DEMO.team, DEMO.goal)
    onClose()
  }, [onClose])
  const next = useCallback(() => {
    if (!ready) return
    if (last) close()
    else setIndex((i) => i + 1)
  }, [ready, last, close])
  const canBack = index > 0 && !step.noBack
  const back = useCallback(() => {
    if (canBack) setIndex((i) => i - 1)
  }, [canBack])

  // The tour owns the keyboard while it's open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation()
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft') back()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [next, back, close])

  const holes = rects.filter((r): r is Rect => r !== null)
  const progress = plan.running ? plan.progress : null

  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal aria-label="Demo">
      {/* The dimmed backdrop with holes over the highlighted parts; it swallows clicks. */}
      <svg className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="white" />
            {holes.map((r, i) => (
              <rect
                key={i}
                className="tour-hole"
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                rx={14}
                fill="black"
              />
            ))}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(2,6,16,0.68)" mask="url(#tour-mask)" />
        {holes.map((r, i) => (
          <rect
            key={i}
            className="tour-hole tour-ring"
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            rx={14}
            fill="none"
          />
        ))}
      </svg>

      <div
        key={index}
        className="tour-card absolute space-y-3 rounded-2xl bg-[#0a101c] p-5 shadow-[0_30px_80px_-16px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.08),0_0_40px_-10px_rgba(59,130,246,0.5)]"
        style={cardStyle(step, rects)}
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-sky-300 uppercase">
            <Sparkles className="size-3.5" /> Demo · {index + 1} of {STEPS.length}
          </span>
          <button
            onClick={close}
            className="rounded-md p-1 text-slate-500 transition hover:bg-white/10 hover:text-white"
            aria-label="End the demo"
          >
            <X className="size-4" />
          </button>
        </div>
        <h2 className="text-base font-semibold text-white">{step.title}</h2>
        <p className="text-sm leading-relaxed text-slate-300">{step.body}</p>

        {progress !== null && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Searching…</span>
              <span className="tabular-nums">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400 transition-[width] duration-150"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <div className="flex flex-1 gap-1">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-1 rounded-full transition-all duration-300 ${
                  i === index
                    ? 'w-5 bg-sky-400'
                    : i < index
                      ? 'w-2 bg-sky-400/50'
                      : 'w-2 bg-white/15'
                }`}
              />
            ))}
          </div>
          {canBack && (
            <button
              onClick={back}
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
            >
              <ArrowLeft className="size-4" /> Back
            </button>
          )}
          <button
            onClick={next}
            disabled={!ready}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-b from-blue-500 to-blue-600 px-3.5 text-sm font-semibold text-white shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_6px_20px_-6px_rgba(59,130,246,0.8)] transition hover:from-blue-400 hover:to-blue-500 active:scale-[0.98] disabled:opacity-50"
          >
            {last ? (
              <>
                Start planning <Check className="size-4" />
              </>
            ) : ready ? (
              <>
                Next <ArrowRight className="size-4" />
              </>
            ) : (
              'Searching…'
            )}
          </button>
        </div>
        {index === 0 && (
          <p className="text-[11px] text-slate-500">
            <Kbd>
              <ArrowRight className="size-3" />
            </Kbd>{' '}
            next ·{' '}
            <Kbd>
              <ArrowLeft className="size-3" />
            </Kbd>{' '}
            back · <Kbd>Esc</Kbd> to leave at any time
          </p>
        )}
      </div>
    </div>
  )
}
