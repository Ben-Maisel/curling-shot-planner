import type { GameState } from '@curling/engine'
import { useEffect, useRef, useState } from 'react'
import { drawState, HOUSE_END_VIEW } from '../render/drawSheet.ts'
import { fitViewport, type WorldRect } from '../render/viewport.ts'

interface Props {
  state: GameState
  view?: WorldRect
}

/** Renders the sheet and stones to a canvas that fills its container, sharp on high-DPI screens. */
export function SheetCanvas({ state, view = HOUSE_END_VIEW }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      setSize({ width: Math.floor(width), height: Math.floor(height) })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || size.width === 0 || size.height === 0) return

    const dpr = window.devicePixelRatio || 1
    canvas.width = size.width * dpr
    canvas.height = size.height * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const vp = fitViewport(view, size.width, size.height)
    drawState(ctx, vp, view, state)
  }, [state, view, size])

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
        style={{ width: size.width, height: size.height }}
        aria-label="Curling sheet"
      />
    </div>
  )
}
