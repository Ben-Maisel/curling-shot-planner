/** Controls for replaying the last throw: play/pause, scrub, speed. */
import { RATES, useApp, type Rate } from '../state/store.ts'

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

  return (
    <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-lg bg-white/95 px-3 py-2 text-sm shadow-lg ring-1 ring-slate-900/5 backdrop-blur">
      <button
        className="w-16 rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-white hover:bg-slate-700"
        onClick={togglePlay}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
      </button>
      <input
        type="range"
        className="min-w-0 flex-1 accent-house-blue"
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
      <span className="w-20 text-right text-xs text-slate-500 tabular-nums">
        {t.toFixed(1)} / {result.duration.toFixed(1)} s
      </span>
      <select
        className="rounded border border-slate-200 px-1 py-0.5 text-xs"
        value={rate}
        onChange={(e) => setRate(Number(e.target.value) as Rate)}
        aria-label="Playback speed"
      >
        {RATES.map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>
      <button
        className="rounded px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        onClick={endPlayback}
        aria-label="Close playback"
        title="Close (Esc)"
      >
        ×
      </button>
    </div>
  )
}
