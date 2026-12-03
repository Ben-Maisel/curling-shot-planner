/** Throw mode: set speed, aim and turn by hand; the dashed line shows where it goes. */
import { shotStats, weightName } from '@curling/engine'
import { useMemo } from 'react'
import { useApp } from '../state/store.ts'
import { Segmented, Slider } from './ui.tsx'

export function ThrowPanel() {
  const shot = useApp((s) => s.shot)
  const setShot = useApp((s) => s.setShot)
  const throwShot = useApp((s) => s.throwShot)
  const busy = useApp((s) => s.playback?.playing ?? false)

  const weight = useMemo(
    () => shotStats({ speed: shot.speed, angle: 0, turn: shot.turn }),
    [shot.speed, shot.turn],
  )

  return (
    <div className="space-y-4">
      <Segmented
        options={[
          ['cw', 'Clockwise ↻'],
          ['ccw', 'Counter ↺'],
        ]}
        value={shot.turn}
        onChange={(turn) => setShot({ turn })}
      />
      <Slider
        label="Speed at hog line"
        value={shot.speed}
        min={1.5}
        max={4.0}
        step={0.005}
        onChange={(speed) => setShot({ speed })}
        display={`${shot.speed.toFixed(2)} m/s`}
        hint={`${weight.hogToHog !== null ? `${weight.hogToHog.toFixed(1)} s hog-to-hog · ` : ''}${weightName(weight)}`}
      />
      <Slider
        label="Aim"
        value={shot.aimDeg}
        min={-6}
        max={6}
        step={0.01}
        onChange={(aimDeg) => setShot({ aimDeg })}
        display={`${Math.abs(shot.aimDeg).toFixed(2)}° ${shot.aimDeg < 0 ? 'left' : shot.aimDeg > 0 ? 'right' : ''}`}
      />
      <p className="text-xs text-slate-400">
        Arrow keys nudge the aim (←→) and the weight (↑↓); hold Shift for finer steps.
      </p>
      <button
        className="w-full rounded-md bg-house-blue px-3 py-2 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50"
        onClick={throwShot}
        disabled={busy}
      >
        Throw <kbd className="ml-1 text-xs text-blue-200">Space</kbd>
      </button>
    </div>
  )
}
