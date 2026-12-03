import type { Vec2 } from '@curling/engine'

/**
 * Maps engine (world) coordinates in meters to canvas pixels, in one of two
 * orientations:
 *
 *   vertical:   the target end at the top. World +y (down the sheet) is screen
 *               up, world +x (thrower's right) is screen right.
 *   horizontal: the target end on the right. World +y is screen right, world +x
 *               is screen down (the thrower faces right, so their right is down).
 *
 * Both are rotations of the same picture, so curl, spin and left/right read the
 * same way on screen.
 */
export type Orientation = 'vertical' | 'horizontal'

export interface Viewport {
  readonly orientation: Orientation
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

export const toScreen = (vp: Viewport, p: Vec2): { x: number; y: number } =>
  vp.orientation === 'vertical'
    ? { x: vp.originX + p.x * vp.scale, y: vp.originY - p.y * vp.scale }
    : { x: vp.originX + p.y * vp.scale, y: vp.originY + p.x * vp.scale }

export const toWorld = (vp: Viewport, sx: number, sy: number): Vec2 =>
  vp.orientation === 'vertical'
    ? { x: (sx - vp.originX) / vp.scale, y: (vp.originY - sy) / vp.scale }
    : { x: (sy - vp.originY) / vp.scale, y: (sx - vp.originX) / vp.scale }

/** A world direction (not a point) on screen, in pixels. */
export const toScreenVector = (vp: Viewport, v: Vec2): { x: number; y: number } =>
  vp.orientation === 'vertical'
    ? { x: v.x * vp.scale, y: -v.y * vp.scale }
    : { x: v.y * vp.scale, y: v.x * vp.scale }

/** Screen rectangle covering a world rectangle. */
export const screenRect = (
  vp: Viewport,
  r: WorldRect,
): { x: number; y: number; w: number; h: number } => {
  const a = toScreen(vp, { x: r.minX, y: r.minY })
  const b = toScreen(vp, { x: r.maxX, y: r.maxY })
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  }
}

/** The orientation that shows `rect` largest in a width × height canvas. */
export const bestOrientation = (rect: WorldRect, width: number, height: number): Orientation => {
  const long = rect.maxY - rect.minY
  const short = rect.maxX - rect.minX
  const vertical = Math.min(width / short, height / long)
  const horizontal = Math.min(width / long, height / short)
  return horizontal > vertical * 1.1 ? 'horizontal' : 'vertical'
}

/** Largest viewport that shows `rect` centered inside a width × height canvas. */
export const fitViewport = (
  rect: WorldRect,
  width: number,
  height: number,
  paddingPx = 16,
  orientation: Orientation = 'vertical',
): Viewport => {
  const w = rect.maxX - rect.minX
  const h = rect.maxY - rect.minY
  const cx = (rect.minX + rect.maxX) / 2
  const cy = (rect.minY + rect.maxY) / 2
  if (orientation === 'vertical') {
    const scale = Math.max(0, Math.min((width - 2 * paddingPx) / w, (height - 2 * paddingPx) / h))
    return { orientation, scale, originX: width / 2 - cx * scale, originY: height / 2 + cy * scale }
  }
  const scale = Math.max(0, Math.min((width - 2 * paddingPx) / h, (height - 2 * paddingPx) / w))
  return { orientation, scale, originX: width / 2 - cy * scale, originY: height / 2 - cx * scale }
}
