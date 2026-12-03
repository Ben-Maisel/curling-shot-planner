import type { Vec2 } from '@curling/engine'

/**
 * Maps engine (world) coordinates in meters to canvas pixels.
 * The sheet is drawn vertically with the target end at the top, so world +y
 * (down the sheet) is screen up and world +x (thrower's right) is screen right.
 */
export interface Viewport {
  /** Pixels per meter. */
  readonly scale: number
  /** Screen position of the world origin (the button). */
  readonly originX: number
  readonly originY: number
}

export interface WorldRect {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
}

export const toScreen = (vp: Viewport, p: Vec2): { x: number; y: number } => ({
  x: vp.originX + p.x * vp.scale,
  y: vp.originY - p.y * vp.scale,
})

export const toWorld = (vp: Viewport, sx: number, sy: number): Vec2 => ({
  x: (sx - vp.originX) / vp.scale,
  y: (vp.originY - sy) / vp.scale,
})

/** Largest viewport that shows `rect` centered inside a width × height canvas. */
export const fitViewport = (
  rect: WorldRect,
  width: number,
  height: number,
  paddingPx = 16,
): Viewport => {
  const w = rect.maxX - rect.minX
  const h = rect.maxY - rect.minY
  const scale = Math.max(0, Math.min((width - 2 * paddingPx) / w, (height - 2 * paddingPx) / h))
  const cx = (rect.minX + rect.maxX) / 2
  const cy = (rect.minY + rect.maxY) / 2
  return {
    scale,
    originX: width / 2 - cx * scale,
    originY: height / 2 + cy * scale,
  }
}
