/**
 * How forgiving is the chosen shot? Every release on a grid around it (speed ±5%,
 * aim ±0.6°) colored by whether it still achieves the goal, with ellipses at 1
 * and 2 standard deviations of the assumed release error.
 */
import { DEFAULT_NOISE, type ForgivenessMap } from '@curling/engine'
import { useEffect, useRef } from 'react'

const SIZE = 240
const PAD = { left: 34, right: 8, top: 8, bottom: 28 }

export function ForgivenessChart({ map }: { map: ForgivenessMap }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const rows = map.speedOffsets.length
  const cols = map.aimOffsets.length
  const total = rows * cols
  const ok = map.success.flat().filter(Boolean).length

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = SIZE * dpr
    canvas.height = SIZE * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, SIZE, SIZE)

    const w = SIZE - PAD.left - PAD.right
    const h = SIZE - PAD.top - PAD.bottom
    const cw = w / cols
    const ch = h / rows
    const maxLoss = Math.max(1, ...map.loss.flat().filter(Number.isFinite))
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = PAD.left + c * cw
        // Faster at the top.
        const y = PAD.top + (rows - 1 - r) * ch
        if (map.success[r]![c]) {
          ctx.fillStyle = '#2f6fb3'
        } else {
          const l = Math.min(1, map.loss[r]![c]! / maxLoss)
          const v = Math.round(236 - 90 * Math.sqrt(l))
          ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 10})`
        }
        ctx.fillRect(x, y, cw + 0.5, ch + 0.5)
      }
    }

    // Release-error ellipses, in the map's axes.
    const sx = w / (map.aimOffsets.at(-1)! - map.aimOffsets[0]!)
    const sy = h / (map.speedOffsets.at(-1)! - map.speedOffsets[0]!)
    const cx = PAD.left + w / 2
    const cy = PAD.top + h / 2
    ctx.strokeStyle = '#f8fafc'
    ctx.lineWidth = 1.5
    for (const k of [1, 2]) {
      ctx.setLineDash(k === 1 ? [] : [4, 3])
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
    ctx.strokeStyle = '#0f172a'
    ctx.beginPath()
    ctx.moveTo(cx - 5, cy)
    ctx.lineTo(cx + 5, cy)
    ctx.moveTo(cx, cy - 5)
    ctx.lineTo(cx, cy + 5)
    ctx.stroke()

    ctx.fillStyle = '#64748b'
    ctx.font = '10px system-ui, sans-serif'
    ctx.textAlign = 'center'
    const aimMax = (map.aimOffsets.at(-1)! * 180) / Math.PI
    ctx.fillText(`−${aimMax.toFixed(1)}°`, PAD.left + 10, SIZE - 14)
    ctx.fillText('aim', PAD.left + w / 2, SIZE - 4)
    ctx.fillText(`+${aimMax.toFixed(1)}°`, PAD.left + w - 12, SIZE - 14)
    ctx.save()
    ctx.translate(10, PAD.top + h / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.fillText('speed', 0, 0)
    ctx.restore()
    ctx.textAlign = 'right'
    const spMax = map.speedOffsets.at(-1)! * 100
    ctx.fillText(`+${spMax.toFixed(0)}%`, PAD.left - 3, PAD.top + 9)
    ctx.fillText(`−${spMax.toFixed(0)}%`, PAD.left - 3, PAD.top + h)
  }, [map, rows, cols])

  return (
    <figure className="space-y-1">
      <canvas ref={ref} style={{ width: SIZE, height: SIZE }} className="mx-auto block" />
      <figcaption className="text-xs text-slate-500">
        <span className="font-medium text-slate-700">How forgiving:</span> blue releases still work
        ({Math.round((100 * ok) / total)}% of this window). Ellipses show the assumed release error
        at 1 and 2 standard deviations.
      </figcaption>
    </figure>
  )
}
