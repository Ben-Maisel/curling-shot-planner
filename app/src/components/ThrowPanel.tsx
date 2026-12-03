/** Throw mode: set speed, aim and turn by hand; the dashed line shows where it goes. */
import { shotStats, weightName } from '@curling/engine'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Keyboard,
  RotateCcw,
  RotateCw,
  Timer,
} from 'lucide-react'
import { useMemo } from 'react'
import { useApp } from '../state/store.ts'
import { Kbd, Section, Segmented, Slider } from './ui.tsx'

export function ThrowPanel() {
  const shot = useApp((s) => s.shot)
  const setShot = useApp((s) => s.setShot)

  const weight = useMemo(
    () => shotStats({ speed: shot.speed, angle: 0, turn: shot.turn }),
    [shot.speed, shot.turn],
  )

  return (
    <div className="fade-in space-y-6">
      <Section title="Turn">
        <Segmented
          options={[
            {
              value: 'cw',
              label: (
                <>
                  <RotateCw className="size-3.5" /> Clockwise
                </>
              ),
              tooltip: 'In-turn for a right-hander: curls right',
            },
            {
              value: 'ccw',
              label: (
                <>
                  <RotateCcw className="size-3.5" /> Counter
                </>
              ),
              tooltip: 'Out-turn for a right-hander: curls left',
            },
          ]}
          value={shot.turn}
          onChange={(turn) => setShot({ turn })}
        />
      </Section>

      <Section title="Weight and line">
        <Slider
          label="Speed at the hog line"
          value={shot.speed}
          min={1.5}
          max={4.0}
          step={0.005}
          onChange={(speed) => setShot({ speed })}
          display={`${shot.speed.toFixed(2)} m/s`}
          minLabel="Guard"
          maxLabel="Peel"
          hint={
            <span className="inline-flex items-center gap-1.5">
              <Timer className="size-3.5 text-slate-500" />
              {weight.hogToHog !== null && (
                <span className="tabular-nums">{weight.hogToHog.toFixed(1)} s hog-to-hog ·</span>
              )}
              <span>{weightName(weight)[0]!.toUpperCase() + weightName(weight).slice(1)}</span>
            </span>
          }
        />
        <Slider
          label="Aim"
          value={shot.aimDeg}
          min={-6}
          max={6}
          step={0.01}
          onChange={(aimDeg) => setShot({ aimDeg })}
          display={`${Math.abs(shot.aimDeg).toFixed(2)}° ${shot.aimDeg < 0 ? 'left' : shot.aimDeg > 0 ? 'right' : ''}`}
          minLabel="Left"
          maxLabel="Right"
        />
      </Section>

      <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Keyboard className="size-3.5" />
        <Kbd>
          <ArrowLeft className="size-3" />
        </Kbd>
        <Kbd>
          <ArrowRight className="size-3" />
        </Kbd>
        aim ·
        <Kbd>
          <ArrowUp className="size-3" />
        </Kbd>
        <Kbd>
          <ArrowDown className="size-3" />
        </Kbd>
        weight · hold <Kbd>Shift</Kbd> for fine steps
      </p>
    </div>
  )
}
