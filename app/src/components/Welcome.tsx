/** A first-visit card on the sheet: the three steps, dismissed for good once closed. */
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

export function Welcome({ onHelp }: { onHelp: () => void }) {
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
    <div className="absolute bottom-3 left-3 z-10 w-[300px] space-y-3 rounded-lg bg-white/95 p-4 text-sm shadow-lg ring-1 ring-slate-900/5">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold text-slate-800">Plan a curling shot in three steps</h2>
        <button
          className="text-slate-400 hover:text-slate-700"
          onClick={close}
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
      <ol className="space-y-2">
        {steps.map(([title, text, go], i) => (
          <li key={title}>
            <button className="flex gap-2.5 text-left" onClick={go}>
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-house-blue text-xs font-medium text-white">
                {i + 1}
              </span>
              <span>
                <span className="block font-medium text-slate-700">{title}</span>
                <span className="block text-xs text-slate-500">{text}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="flex justify-between text-xs">
        <button className="text-house-blue hover:underline" onClick={onHelp}>
          How it works and shortcuts
        </button>
        <button className="rounded bg-slate-800 px-2.5 py-1 font-medium text-white" onClick={close}>
          Got it
        </button>
      </div>
    </div>
  )
}
