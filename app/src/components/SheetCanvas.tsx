import { useEffect, useRef, useState } from 'react'
import { drawScene, HOUSE_END_VIEW, type Scene } from '../render/drawSheet.ts'
import { fitViewport, type WorldRect } from '../render/viewport.ts'

interface Props {
  scene: Scene
  view?: WorldRect
  label?: string
}

/** Renders a scene to a canvas that fills its container, sharp on high-DPI screens. */
export function SheetCanvas({ scene, view = HOUSE_END_VIEW, label = 'Curling sheet' }: Props) {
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
    const w = Math.round(size.width * dpr)
    const h = Math.round(size.height * dpr)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    drawScene(ctx, fitViewport(view, size.width, size.height, 12), view, scene)
  }, [scene, view, size])

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
        style={{ width: size.width, height: size.height }}
        role="img"
        aria-label={label}
      />
    </div>
  )
}
