/**
 * "How forgiving is this shot?" The planned shot is in the middle; every other
 * cell is the same shot thrown a little heavier or lighter (up/down) or aimed a
 * little left or right. Green cells still achieve the goal. The ellipses show
 * where a typical throw lands (1 and 2 standard deviations of release error).
 *
 * Above the chart, the same information in words: how often it works, how much
 * weight and line error it tolerates, and which of the two matters more.
 */
import { DEFAULT_NOISE, type ForgivenessMap } from '@curling/engine'
import { useEffect, useRef } from 'react'

const W = 236
const H = 200
const PAD = { left: 18, right: 6, top: 6, bottom: 18 }
const OK = '#34d399'
const MISS = 'rgba(255, 255, 255, 0.06)'

/** The contiguous run of successes through the middle of a line of cells, as offsets. */
const window1d = (ok: readonly boolean[], offsets: readonly number[]): [number, number] | null => {
  const c = Math.floor(ok.length / 2)
  if (!ok[c]) return null
  let lo = c
  let hi = c
  while (lo > 0 && ok[lo - 1]) lo--
  while (hi < ok.length - 1 && ok[hi + 1]) hi++
  return [offsets[lo]!, offsets[hi]!]
}

const pct = (x: number) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`
const deg = (rad: number) => `${rad > 0 ? '+' : ''}${((rad * 180) / Math.PI).toFixed(2)}°`

/** "−3.3% to ≥ +5.0%": a side that reaches the chart's edge may go further. */
const range = (
  [lo, hi]: [number, number],
  offsets: readonly number[],
  fmt: (x: number) => string,
) => `${lo <= offsets[0]! ? '≤ ' : ''}${fmt(lo)} to ${hi >= offsets.at(-1)! ? '≥ ' : ''}${fmt(hi)}`

export function ForgivenessChart({
  map,
  successProbability,
}: {
  map: ForgivenessMap
  successProbability?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const rows = map.speedOffsets.length
  const cols = map.aimOffsets.length
  const mid = Math.floor(rows / 2)

  const line = window1d(map.success[mid]!, map.aimOffsets)
  const weight = window1d(
    map.success.map((r) => r[Math.floor(cols / 2)]!),
    map.speedOffsets,
  )
  // How many typical errors fit inside each window (the smaller side), to say which matters more.
  const lineRoom = line ? Math.min(-line[0], line[1]) / DEFAULT_NOISE.aim : 0
  const weightRoom = weight ? Math.min(-weight[0], weight[1]) / DEFAULT_NOISE.speed : 0

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.max(2, window.devicePixelRatio || 1)
    canvas.width = W * dpr
    canvas.height = H * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    const w = W - PAD.left - PAD.right
    const h = H - PAD.top - PAD.bottom
    const cw = w / cols
    const ch = h / rows
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(PAD.left, PAD.top, w, h, 6)
    ctx.clip()
    ctx.fillStyle = MISS
    ctx.fillRect(PAD.left, PAD.top, w, h)
    ctx.fillStyle = OK
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++)
        if (map.success[r]![c])
          ctx.fillRect(PAD.left + c * cw, PAD.top + (rows - 1 - r) * ch, cw + 0.6, ch + 0.6)
    ctx.restore()

    // Typical release error, 1 and 2 standard deviations.
    const sx = w / (map.aimOffsets.at(-1)! - map.aimOffsets[0]!)
    const sy = h / (map.speedOffsets.at(-1)! - map.speedOffsets[0]!)
    const cx = PAD.left + w / 2
    const cy = PAD.top + h / 2
    ctx.strokeStyle = '#f8fafc'
    ctx.lineWidth = 1.25
    for (const k of [1, 2]) {
      ctx.setLineDash(k === 1 ? [] : [3, 3])
      ctx.beginPath()
      ctx.ellipse(
        cx,
        cy,
        k * DEFAULT_NOISE.aim * sx,
        k * DEFAULT_NOISE.speed * sy,
        0,
        0,
        Math.PI * 2,
      )
      ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(cx, cy, 3, 0, Math.PI * 2)
    ctx.fillStyle = '#f8fafc'
    ctx.fill()

    ctx.fillStyle = '#94a3b8'
    ctx.font = '10px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('← aimed left', PAD.left + w * 0.22, H - 5)
    ctx.fillText('aimed right →', PAD.left + w * 0.78, H - 5)
    ctx.save()
    ctx.translate(10, PAD.top + h / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.fillText('← lighter      heavier →', 0, 0)
    ctx.restore()
  }, [map, rows, cols])

  const verdict =
    !line || !weight
      ? 'Even a perfect throw is on the edge here.'
      : lineRoom < weightRoom
        ? 'Line is what matters: hit your mark.'
        : weightRoom < lineRoom
          ? 'Weight is what matters: get the speed right.'
          : 'Weight and line matter about equally.'

  return (
    <figure className="space-y-2.5 rounded-xl bg-black/25 p-3.5 ring-1 ring-white/[0.07]">
      <figcaption className="space-y-1">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-semibold text-slate-100">How forgiving is it?</span>
          {successProbability !== undefined && (
            <span className="text-xs text-slate-400">
              works{' '}
              <span className="font-semibold text-white">
                {Math.round(successProbability * 100)}%
              </span>{' '}
              of the time
            </span>
          )}
        </div>
        <p className="text-xs text-sky-200">{verdict}</p>
        <dl className="grid grid-cols-2 gap-x-3 text-[11px] text-slate-400">
          <div>
            <dt className="inline">Weight: </dt>
            <dd className="inline font-medium text-slate-100 tabular-nums">
              {weight ? range(weight, map.speedOffsets, pct) : 'no margin'}
            </dd>
          </div>
          <div>
            <dt className="inline">Line: </dt>
            <dd className="inline font-medium text-slate-100 tabular-nums">
              {line ? range(line, map.aimOffsets, deg) : 'no margin'}
            </dd>
          </div>
        </dl>
      </figcaption>
      <canvas ref={ref} style={{ width: W, height: H }} className="mx-auto block" />
      <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-sm" style={{ background: OK }} /> still works
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-sm bg-white/10 ring-1 ring-white/10" /> misses
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-full border border-slate-200" /> typical throws
        </span>
      </p>
    </figure>
  )
}
