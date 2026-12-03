/** Controls for replaying the last throw: play/pause, scrub, speed. */
import { Pause, Play, RotateCcw, X } from 'lucide-react'
import { RATES, useApp, type Rate } from '../state/store.ts'
import { IconButton, Segmented } from './ui.tsx'

export function PlaybackBar() {
  const playback = useApp((s) => s.playback)
  const rate = useApp((s) => s.rate)
  const setRate = useApp((s) => s.setRate)
  const togglePlay = useApp((s) => s.togglePlay)
  const setPlaybackTime = useApp((s) => s.setPlaybackTime)
  const endPlayback = useApp((s) => s.endPlayback)
  if (!playback) return null
  const { t, playing, result } = playback
  const atEnd = t >= result.duration
  const pct = (t / result.duration) * 100

  return (
    <div className="fade-in absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl bg-slate-950/80 px-3 py-2 text-sm shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/10 backdrop-blur-xl">
      <button
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-slate-900 shadow-[0_0_20px_rgba(255,255,255,0.25)] transition hover:scale-105 active:scale-95"
        onClick={togglePlay}
        aria-label={playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
      >
        {playing ? (
          <Pause className="size-4 fill-current" />
        ) : atEnd ? (
          <RotateCcw className="size-4" />
        ) : (
          <Play className="ml-0.5 size-4 fill-current" />
        )}
      </button>
      <input
        type="range"
        className="range min-w-0 flex-1"
        style={{ ['--fill' as string]: `${pct}%` }}
        min={0}
        max={result.duration}
        step={0.01}
        value={t}
        onChange={(e) => {
          if (playing) togglePlay()
          setPlaybackTime(Number(e.target.value))
        }}
        aria-label="Playback position"
      />
      <span className="w-[84px] shrink-0 text-right text-xs text-slate-400 tabular-nums">
        <span className="text-slate-100">{t.toFixed(1)}</span> / {result.duration.toFixed(1)} s
      </span>
      <div className="hidden w-[210px] shrink-0 sm:block">
        <Segmented
          size="sm"
          options={RATES.map((r) => ({ value: String(r), label: `${r}×` }))}
          value={String(rate)}
          onChange={(v) => setRate(Number(v) as Rate)}
        />
      </div>
      <IconButton label="Close replay" shortcut="Esc" onClick={endPlayback} className="size-8">
        <X className="size-4" />
      </IconButton>
    </div>
  )
}
