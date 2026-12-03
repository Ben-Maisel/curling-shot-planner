import type { Vec2 } from '@curling/engine'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { drawScene, HOUSE_END_VIEW, type Scene } from '../render/drawSheet.ts'
import {
  fitViewport,
  toWorld,
  type Orientation,
  type Viewport,
  type WorldRect,
} from '../render/viewport.ts'

export interface SheetPointer {
  readonly type: 'down' | 'move' | 'up' | 'leave' | 'context'
  /** Pointer position in engine coordinates (m). */
  readonly world: Vec2
  readonly button: number
  readonly shiftKey: boolean
  /** Pixels per meter, for hit-testing with a minimum on-screen size. */
  readonly scale: number
}

interface Props {
  scene: Scene
  view?: WorldRect
  label?: string
  onPointer?: (e: SheetPointer) => void
  cursor?: string
  orientation?: Orientation
}

/**
 * Canvas pixels per CSS pixel. At least 2, so the sheet stays crisp (smooth arcs,
 * sharp lines) even on displays that report a pixel ratio of 1, and at most 3.
 */
const renderScale = () => Math.min(3, Math.max(2, window.devicePixelRatio || 1))

/** Renders a scene to a canvas that fills its container, sharp on high-DPI screens. */
export function SheetCanvas({
  scene,
  view = HOUSE_END_VIEW,
  label = 'Curling sheet',
  onPointer,
  cursor,
  orientation = 'vertical',
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewportRef = useRef<Viewport | null>(null)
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

    const dpr = renderScale()
    const w = Math.round(size.width * dpr)
    const h = Math.round(size.height * dpr)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const vp = fitViewport(view, size.width, size.height, 12, orientation)
    viewportRef.current = vp
    drawScene(ctx, vp, view, scene)
  }, [scene, view, size, orientation])

  const emit = (type: SheetPointer['type'], e: PointerEvent<HTMLCanvasElement>) => {
    const vp = viewportRef.current
    if (!onPointer || !vp) return
    const rect = e.currentTarget.getBoundingClientRect()
    onPointer({
      type,
      world: toWorld(vp, e.clientX - rect.left, e.clientY - rect.top),
      button: e.button,
      shiftKey: e.shiftKey,
      scale: vp.scale,
    })
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 touch-none"
        style={{ width: size.width, height: size.height, cursor }}
        role="img"
        aria-label={label}
        onPointerDown={(e) => {
          if (e.button === 2) return
          e.currentTarget.setPointerCapture(e.pointerId)
          emit('down', e)
        }}
        onPointerMove={(e) => emit('move', e)}
        onPointerUp={(e) => emit('up', e)}
        onPointerLeave={(e) => emit('leave', e)}
        onContextMenu={(e) => {
          if (!onPointer) return
          e.preventDefault()
          emit('context', e as unknown as PointerEvent<HTMLCanvasElement>)
        }}
      />
    </div>
  )
}
