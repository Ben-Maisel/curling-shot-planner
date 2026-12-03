import { useEffect, useState } from 'react'
import { GoalPanel } from './components/GoalPanel.tsx'
import { HelpDialog } from './components/HelpDialog.tsx'
import { Welcome } from './components/Welcome.tsx'
import { HouseView } from './components/HouseView.tsx'
import { PlaybackBar } from './components/PlaybackBar.tsx'
import { ScoreCard } from './components/ScoreCard.tsx'
import { SetupPanel } from './components/SetupPanel.tsx'
import { ThrowPanel } from './components/ThrowPanel.tsx'
import { TEAM_DOT, TEAM_LABEL } from './components/names.ts'
import { Panel, Segmented } from './components/ui.tsx'
import { FULL_SHEET_VIEW } from './render/drawSheet.ts'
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

const MODES: [Mode, string][] = [
  ['setup', 'Setup'],
  ['plan', 'Plan'],
  ['throw', 'Throw'],
]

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
  const [copied, setCopied] = useState(false)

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
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt('Copy this link', url)
    }
  }

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
        <h1 className="text-lg font-semibold tracking-tight">Curling Shot Planner</h1>
        <span className="hidden text-xs text-slate-400 sm:inline">
          physics-based shot search · championship ice
        </span>
        <div className="ml-auto flex items-center gap-1 text-sm">
          <button
            className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
            onClick={undo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
          >
            ↶ Undo
          </button>
          <button
            className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
            onClick={redo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
          >
            ↷ Redo
          </button>
          <button
            className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100"
            onClick={share}
            title="Copy a link to this position and goal"
          >
            {copied ? 'Link copied' : 'Share'}
          </button>
          <button
            className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100"
            onClick={() => setHelp(true)}
            title="Help (?)"
          >
            ?
          </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section className="flex h-[62vh] shrink-0 bg-slate-800 lg:h-auto lg:min-w-0 lg:flex-1">
          <div className="hidden w-16 shrink-0 md:block" title="Whole sheet">
            <HouseView view={FULL_SHEET_VIEW} overview />
          </div>
          <div className="relative min-w-0 flex-1">
            <HouseView />
            <div
              id="sheet-overlay"
              className="pointer-events-none absolute top-3 right-3 flex flex-col items-end gap-3"
            />
            <PlaybackBar />
            <Welcome onHelp={() => setHelp(true)} />
          </div>
        </section>

        <aside className="w-full space-y-6 overflow-y-auto border-slate-200 bg-white p-5 lg:w-[380px] lg:shrink-0 lg:border-l">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-slate-500">To throw</span>
              <div className="flex-1">
                <Segmented
                  options={(['red', 'yellow'] as const).map((t) => [
                    t,
                    <span key={t} className="inline-flex items-center gap-1.5">
                      <span className={`size-2.5 rounded-full ${TEAM_DOT[t]}`} />
                      {TEAM_LABEL[t]}
                    </span>,
                  ])}
                  value={team}
                  onChange={setTeam}
                />
              </div>
            </div>
            <nav className="flex border-b border-slate-200 text-sm" aria-label="Mode">
              {MODES.map(([m, label], i) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`-mb-px flex-1 border-b-2 px-2 py-2 transition ${
                    mode === m
                      ? 'border-house-blue font-medium text-house-blue'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {label} <kbd className="ml-0.5 text-[10px] text-slate-400">{i + 1}</kbd>
                </button>
              ))}
            </nav>
          </div>

          {mode === 'setup' && <SetupPanel />}
          {/* Kept mounted so suggestions and the search survive switching tabs. */}
          <div hidden={mode !== 'plan'}>
            <GoalPanel />
          </div>
          {mode === 'throw' && <ThrowPanel />}

          <Panel title="The end so far">
            <ScoreCard />
          </Panel>
        </aside>
      </main>

      {help && <HelpDialog onClose={() => setHelp(false)} />}
    </div>
  )
}
