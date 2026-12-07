import {
  CircleHelp,
  Crosshair,
  LayoutGrid,
  Play,
  Redo2,
  Share2,
  Sparkles,
  Undo2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { ActionBar } from './components/ActionBar.tsx'
import { FpsMeter } from './components/FpsMeter.tsx'
import { GoalPanel } from './components/GoalPanel.tsx'
import { HelpDialog } from './components/HelpDialog.tsx'
import { Welcome } from './components/Welcome.tsx'
import { PlaybackBar } from './components/PlaybackBar.tsx'
import { SheetArea } from './components/SheetArea.tsx'
import { SetupPanel } from './components/SetupPanel.tsx'
import { ThrowPanel } from './components/ThrowPanel.tsx'
import { Tour } from './components/Tour.tsx'
import { TEAM_DOT, TEAM_LABEL } from './components/names.ts'
import { PlanProvider } from './components/plan.tsx'
import { IconButton, Kbd, Segmented, Toast, TooltipProvider } from './components/ui.tsx'
import { DEFAULT_GOAL } from './state/goal.ts'
import { PRESETS } from './state/presets.ts'
import { randomPosition } from './state/randomize.ts'
import { useApp, type Mode } from './state/store.ts'
import { decodeShared, encodeShared } from './state/url.ts'

// Start from a shared link if there is one, otherwise from a mid-end position.
{
  const shared = decodeShared(window.location.hash)
  const start = shared ?? PRESETS.find((p) => p.name === 'Crowded house')!
  useApp.setState({ position: start.state, team: start.team, goal: start.goal })
}

const SHOW_FPS = new URLSearchParams(window.location.search).has('fps')

const MODES: [Mode, string][] = [
  ['setup', 'Setup'],
  ['plan', 'Plan'],
  ['throw', 'Throw'],
]
const MODE_ICONS = { setup: LayoutGrid, plan: Crosshair, throw: Play }
const MODE_TIPS = {
  setup: 'Arrange the stones',
  plan: 'Pick a goal and find the shot',
  throw: 'Aim and throw by hand',
}

/** Advances playback time every animation frame while playing. */
function usePlaybackClock() {
  const playing = useApp((s) => s.playback?.playing ?? false)
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const { playback, rate } = useApp.getState()
      if (!playback?.playing) return
      // Browsers stop animation frames in background tabs; cap the step so a replay
      // resumes where it paused instead of jumping ahead.
      const t = playback.t + Math.min((now - last) / 1000, 0.1) * rate
      last = now
      const end = playback.result.duration
      useApp.setState({
        playback: { ...playback, t: Math.min(t, end), playing: t < end },
      })
      if (t < end) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])
}

/** Keeps the URL hash in step with the position, team and goal, so the link can be shared. */
function useUrlSync() {
  useEffect(() => {
    let timer = 0
    const unsubscribe = useApp.subscribe((s, prev) => {
      if (s.dragFrom) return
      if (s.position === prev.position && s.team === prev.team && s.goal === prev.goal) return
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const { position, team, goal } = useApp.getState()
        window.history.replaceState(null, '', `#${encodeShared({ state: position, team, goal })}`)
      }, 250)
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [])
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.tagName === 'TEXTAREA' ||
    t.tagName === 'SELECT' ||
    (t.tagName === 'INPUT' &&
      (t as HTMLInputElement).type !== 'range' &&
      (t as HTMLInputElement).type !== 'checkbox'))

function useShortcuts(toggleHelp: () => void, closeHelp: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const app = useApp.getState()
      const mod = e.ctrlKey || e.metaKey
      const key = e.key

      if (mod && key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) app.redo()
        else app.undo()
        return
      }
      if (mod && key.toLowerCase() === 'y') {
        e.preventDefault()
        app.redo()
        return
      }
      if (mod || e.altKey) return

      switch (key) {
        case '1':
        case '2':
        case '3':
          app.setMode(MODES[Number(key) - 1]![0])
          break
        case ' ':
          e.preventDefault()
          if (
            app.playback &&
            (app.playback.playing || app.playback.t < app.playback.result.duration)
          )
            app.togglePlay()
          else app.throwShot()
          break
        case 'Enter':
          if (app.mode === 'plan') {
            e.preventDefault()
            document.querySelector<HTMLButtonElement>('[data-action="solve"]')?.click()
          }
          break
        case 't':
        case 'T':
          app.setTeam(app.team === 'red' ? 'yellow' : 'red')
          break
        case 'r':
        case 'R':
          if (app.mode === 'setup')
            app.load(randomPosition(app.team), app.team, { ...DEFAULT_GOAL, kind: app.goal.kind })
          break
        case 'Delete':
        case 'Backspace':
          if (app.mode === 'setup' && app.selectedId) app.removeStone(app.selectedId)
          break
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown':
          if (app.mode !== 'throw' || e.target instanceof HTMLInputElement) break
          e.preventDefault()
          if (key === 'ArrowLeft' || key === 'ArrowRight') {
            const step = (e.shiftKey ? 0.01 : 0.05) * (key === 'ArrowLeft' ? -1 : 1)
            app.setShot({ aimDeg: Math.max(-6, Math.min(6, app.shot.aimDeg + step)) })
          } else {
            const step = (e.shiftKey ? 0.002 : 0.01) * (key === 'ArrowDown' ? -1 : 1)
            app.setShot({ speed: Math.max(1.5, Math.min(4, app.shot.speed + step)) })
          }
          break
        case 'Escape':
          closeHelp()
          if (app.playback) app.endPlayback()
          else app.select(null)
          document.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.click()
          break
        case '?':
          toggleHelp()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleHelp, closeHelp])
}

export default function App() {
  const mode = useApp((s) => s.mode)
  const setMode = useApp((s) => s.setMode)
  const team = useApp((s) => s.team)
  const setTeam = useApp((s) => s.setTeam)
  const canUndo = useApp((s) => s.past.length > 0)
  const canRedo = useApp((s) => s.future.length > 0)
  const undo = useApp((s) => s.undo)
  const redo = useApp((s) => s.redo)
  const [help, setHelp] = useState(false)
  const [tour, setTour] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  usePlaybackClock()
  useUrlSync()
  useShortcuts(
    () => setHelp((h) => !h),
    () => setHelp(false),
  )

  const share = async () => {
    const { position, team: t, goal } = useApp.getState()
    const url = `${window.location.origin}${window.location.pathname}#${encodeShared({ state: position, team: t, goal })}`
    try {
      await navigator.clipboard.writeText(url)
      setToast('Link copied: it opens this position and goal')
    } catch {
      window.prompt('Copy this link', url)
    }
    setTimeout(() => setToast(null), 2200)
  }

  return (
    <TooltipProvider>
      <PlanProvider>
        <div className="flex h-full flex-col bg-[#0b1220] text-slate-200">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-white/[0.06] bg-[#0d1423]/90 px-4 backdrop-blur sm:px-5">
            <Logo />
            <div className="hidden min-w-0 min-[480px]:block">
              <h1 className="truncate text-[15px] font-semibold tracking-tight text-white">
                Curling Shot Planner
              </h1>
              <p className="hidden truncate text-[11px] text-slate-500 sm:block">
                Physics-based shot search · calibrated to championship ice
              </p>
            </div>
            <div className="ml-auto flex items-center gap-0.5">
              <DemoButton onClick={() => setTour(true)} />
              <span className="mx-1.5 h-5 w-px bg-white/10" />
              <IconButton
                label="Undo"
                shortcut="Ctrl Z"
                side="bottom"
                onClick={undo}
                disabled={!canUndo}
              >
                <Undo2 className="size-[18px]" />
              </IconButton>
              <IconButton
                label="Redo"
                shortcut="Ctrl Shift Z"
                side="bottom"
                onClick={redo}
                disabled={!canRedo}
              >
                <Redo2 className="size-[18px]" />
              </IconButton>
              <span className="mx-1.5 h-5 w-px bg-white/10" />
              <IconButton
                label="Copy a link to this position and goal"
                side="bottom"
                onClick={share}
              >
                <Share2 className="size-[18px]" />
              </IconButton>
              <IconButton
                label="How it works and shortcuts"
                shortcut="?"
                side="bottom"
                onClick={() => setHelp(true)}
              >
                <CircleHelp className="size-[18px]" />
              </IconButton>
            </div>
          </header>

          <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <SheetArea>
              <PlaybackBar />
              <Welcome onHelp={() => setHelp(true)} onDemo={() => setTour(true)} />
            </SheetArea>

            <aside
              data-tour="aside"
              className="flex w-full flex-col border-white/[0.06] bg-[#0f1626] lg:w-[400px] lg:shrink-0 lg:border-l"
            >
              <div className="space-y-3 border-b border-white/[0.06] px-5 pt-4 pb-4">
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-semibold tracking-[0.08em] text-slate-500 uppercase">
                    To throw
                  </span>
                  <div className="flex-1">
                    <Segmented
                      options={(['red', 'yellow'] as const).map((t) => ({
                        value: t,
                        label: (
                          <span className="inline-flex items-center gap-2">
                            <span className={`size-2.5 rounded-full ${TEAM_DOT[t]}`} />
                            {TEAM_LABEL[t]}
                          </span>
                        ),
                        tooltip: `${TEAM_LABEL[t]} throws next (T to switch)`,
                      }))}
                      value={team}
                      onChange={setTeam}
                    />
                  </div>
                </div>
                <nav aria-label="Mode">
                  <Segmented
                    options={MODES.map(([m, label], i) => {
                      const Icon = MODE_ICONS[m]
                      return {
                        value: m,
                        label: (
                          <>
                            <Icon className="size-3.5" />
                            {label}
                          </>
                        ),
                        tooltip: (
                          <span className="inline-flex items-center gap-2">
                            {MODE_TIPS[m]}
                            <Kbd>{i + 1}</Kbd>
                          </span>
                        ),
                      }
                    })}
                    value={mode}
                    onChange={setMode}
                  />
                </nav>
              </div>

              <div data-tour="panel" className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
                {mode === 'setup' && <SetupPanel />}
                {mode === 'plan' && <GoalPanel />}
                {mode === 'throw' && <ThrowPanel />}
              </div>

              <ActionBar />
            </aside>
          </main>

          {help && <HelpDialog onClose={() => setHelp(false)} />}
          {tour && <Tour onClose={() => setTour(false)} />}
          <Toast message={toast} />
          {SHOW_FPS && <FpsMeter />}
        </div>
      </PlanProvider>
    </TooltipProvider>
  )
}

/** The guided demo's button: always glowing, so a first-time visitor can't miss it. */
const DemoButton = ({ onClick }: { onClick: () => void }) => (
  <button
    onClick={onClick}
    className="demo-button group relative mr-1 inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-500 px-4 text-[13px] font-bold tracking-[0.14em] text-white shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_0_0_1px_rgba(147,197,253,0.5)] transition-transform duration-150 hover:scale-[1.04] active:scale-[0.97]"
    aria-label="Start the demo: a one-minute guided tour"
  >
    <span aria-hidden className="demo-glow" />
    <Sparkles className="size-4" />
    DEMO
  </button>
)

/** The app mark: a house seen from above. */
const Logo = () => (
  <svg
    viewBox="0 0 32 32"
    className="size-8 shrink-0 drop-shadow-[0_0_10px_rgba(59,130,246,0.5)]"
    aria-hidden
  >
    <rect width="32" height="32" rx="8" fill="#111a2e" />
    <circle cx="16" cy="16" r="11" fill="#2b6cb0" />
    <circle cx="16" cy="16" r="7.3" fill="#fff" />
    <circle cx="16" cy="16" r="3.7" fill="#d23f4a" />
    <circle cx="16" cy="16" r="1.2" fill="#fff" />
  </svg>
)
