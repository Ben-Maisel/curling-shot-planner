/** A first-visit card on the sheet: the three steps and the demo, dismissed for good once closed. */
import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../state/store.ts'

const KEY = 'csp-welcome-dismissed'

const seen = () => {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function Welcome({ onHelp, onDemo }: { onHelp: () => void; onDemo: () => void }) {
  const [open, setOpen] = useState(() => !seen())
  const setMode = useApp((s) => s.setMode)
  if (!open) return null
  const close = () => {
    setOpen(false)
    try {
      window.localStorage.setItem(KEY, '1')
    } catch {
      // Private browsing: show it again next time.
    }
  }
  const steps: [string, string, () => void][] = [
    [
      'Set up the stones',
      'Place, drag or randomize them, or pick a situation.',
      () => setMode('setup'),
    ],
    [
      'Say what you want',
      'Pick a goal and click its target, then Find the shot.',
      () => setMode('plan'),
    ],
    [
      'Throw it',
      'Compare the suggestions, load one, and watch it play out.',
      () => setMode('plan'),
    ],
  ]
  return (
    <div className="fade-in absolute bottom-4 left-4 z-10 w-[310px] space-y-3.5 rounded-2xl bg-[#0a101c]/95 p-4 text-sm shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold text-white">Plan a curling shot in three steps</h2>
        <button
          className="rounded-md p-1 text-slate-500 transition hover:bg-white/10 hover:text-white"
          onClick={close}
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
      <ol className="space-y-2">
        {steps.map(([title, text, go], i) => (
          <li key={title}>
            <button
              className="group flex w-full gap-3 rounded-lg p-1.5 text-left transition hover:bg-white/[0.06]"
              onClick={go}
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-500 text-xs font-semibold text-white shadow-[0_0_12px_rgba(59,130,246,0.7)]">
                {i + 1}
              </span>
              <span>
                <span className="block font-medium text-slate-100">{title}</span>
                <span className="block text-xs text-slate-400 group-hover:text-slate-300">
                  {text}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <button
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-500 py-2 text-sm font-semibold text-white shadow-[0_6px_20px_-6px_rgba(59,130,246,0.9)] transition hover:brightness-110 active:scale-[0.98]"
        onClick={() => {
          close()
          onDemo()
        }}
      >
        <Sparkles className="size-4" /> Watch the 1-minute demo
      </button>
      <div className="flex justify-between text-xs">
        <button className="text-sky-300 transition hover:text-sky-200" onClick={onHelp}>
          How it works and shortcuts
        </button>
        <button className="text-slate-400 transition hover:text-white" onClick={close}>
          Got it
        </button>
      </div>
    </div>
  )
}
