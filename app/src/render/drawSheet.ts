import {
  HALF_WIDTH,
  LINES,
  RING_RADII,
  STONE_RADIUS,
  TEE_TO_BACK,
  inch,
  type Region,
  type Team,
  type Vec2,
} from '@curling/engine'
import { toScreen, type Viewport, type WorldRect } from './viewport.ts'

export const COLORS = {
  surround: '#1e293b',
  ice: '#f5f9fc',
  line: '#334155',
  hogLine: '#c8414a',
  ring12: '#2f6fb3',
  ring8: '#ffffff',
  ring4: '#c8414a',
  button: '#ffffff',
  granite: '#8b929b',
  graniteDark: '#5f666f',
  team: { red: '#d94a4a', yellow: '#e8c547' } satisfies Record<Team, string>,
  trail: 'rgba(15, 23, 42, 0.55)',
  trailHit: 'rgba(100, 116, 139, 0.45)',
  preview: 'rgba(47, 111, 179, 0.9)',
  altPreview: 'rgba(217, 119, 6, 0.9)',
  goal: '#ea580c',
  goalFill: 'rgba(234, 88, 12, 0.12)',
  protect: '#16a34a',
  selected: '#0f172a',
  hover: 'rgba(15, 23, 42, 0.45)',
} as const

/** What the renderer needs to draw a stone. */
export interface DrawableStone {
  readonly id: string
  readonly team: Team
  readonly x: number
  readonly y: number
  /** Rotation of the handle (rad). */
  readonly angle: number
}

/** The target end of the sheet: from just short of the far hog line to the backboard. */
export const HOUSE_END_VIEW: WorldRect = {
  minX: -HALF_WIDTH,
  maxX: HALF_WIDTH,
  minY: LINES.farHogLine - 0.6,
  maxY: LINES.end,
}

/** The whole sheet, hack to backboard. */
export const FULL_SHEET_VIEW: WorldRect = {
  minX: -HALF_WIDTH,
  maxX: HALF_WIDTH,
  minY: LINES.start,
  maxY: LINES.end,
}

const LINE_WIDTH = inch(0.5) // tee, back and center lines are 1/2 in wide
const HOG_LINE_WIDTH = inch(4)

const drawHouse = (ctx: CanvasRenderingContext2D, vp: Viewport, centerY: number) => {
  const c = toScreen(vp, { x: 0, y: centerY })
  const rings: [number, string][] = [
    [RING_RADII.twelveFoot, COLORS.ring12],
    [RING_RADII.eightFoot, COLORS.ring8],
    [RING_RADII.fourFoot, COLORS.ring4],
    [RING_RADII.button, COLORS.button],
  ]
  for (const [r, color] of rings) {
    ctx.beginPath()
    ctx.arc(c.x, c.y, r * vp.scale, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
}

/** Draws the sheet within `view`: surround, ice, both houses and all lines. */
export const drawSheet = (ctx: CanvasRenderingContext2D, vp: Viewport, view: WorldRect): void => {
  const { width, height } = ctx.canvas
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = COLORS.surround
  ctx.fillRect(0, 0, width, height)
  ctx.restore()

  const topLeft = toScreen(vp, { x: -HALF_WIDTH, y: view.maxY })
  const sheetW = 2 * HALF_WIDTH * vp.scale
  const sheetH = (view.maxY - view.minY) * vp.scale

  ctx.save()
  ctx.beginPath()
  ctx.rect(topLeft.x, topLeft.y, sheetW, sheetH)
  ctx.clip()

  ctx.fillStyle = COLORS.ice
  ctx.fillRect(topLeft.x, topLeft.y, sheetW, sheetH)

  drawHouse(ctx, vp, LINES.teeLine)
  drawHouse(ctx, vp, LINES.nearTeeLine)

  const hLine = (y: number, w: number, color: string) => {
    const s = toScreen(vp, { x: -HALF_WIDTH, y })
    const px = Math.max(1, w * vp.scale)
    ctx.fillStyle = color
    ctx.fillRect(s.x, s.y - px / 2, sheetW, px)
  }
  hLine(LINES.teeLine, LINE_WIDTH, COLORS.line)
  hLine(LINES.backLine, LINE_WIDTH, COLORS.line)
  hLine(LINES.farHogLine, HOG_LINE_WIDTH, COLORS.hogLine)
  hLine(LINES.nearHogLine, HOG_LINE_WIDTH, COLORS.hogLine)
  hLine(LINES.nearTeeLine, LINE_WIDTH, COLORS.line)
  hLine(LINES.nearTeeLine - TEE_TO_BACK, LINE_WIDTH, COLORS.line)

  // Center line, back line to back line
  const cTop = toScreen(vp, { x: 0, y: LINES.backLine })
  const cBottom = toScreen(vp, { x: 0, y: LINES.nearTeeLine - TEE_TO_BACK })
  const cw = Math.max(1, LINE_WIDTH * vp.scale)
  ctx.fillStyle = COLORS.line
  ctx.fillRect(cTop.x - cw / 2, cTop.y, cw, cBottom.y - cTop.y)

  // Hack
  const hack = toScreen(vp, { x: 0, y: LINES.hack })
  ctx.fillStyle = COLORS.line
  ctx.fillRect(hack.x - 0.15 * vp.scale, hack.y - 0.03 * vp.scale, 0.3 * vp.scale, 0.06 * vp.scale)

  ctx.restore()

  ctx.strokeStyle = COLORS.line
  ctx.lineWidth = 1
  ctx.strokeRect(topLeft.x, topLeft.y, sheetW, sheetH)
}

/**
 * Stone bodies (shadow, granite gradient, team cap) are the same for every stone
 * of a team at a given size, and blurred shadows are slow to paint, so each is
 * painted once into an offscreen canvas and copied. Only the handle, which
 * rotates, is drawn each frame.
 */
const sprites = new Map<string, HTMLCanvasElement>()

const bodySprite = (team: Team, r: number, dpr: number): HTMLCanvasElement => {
  const key = `${team}|${r.toFixed(1)}|${dpr}`
  let sprite = sprites.get(key)
  if (sprite) return sprite
  if (sprites.size > 32) sprites.clear()
  const pad = Math.ceil(r * 0.6)
  const size = Math.ceil(2 * (r + pad))
  sprite = document.createElement('canvas')
  sprite.width = Math.ceil(size * dpr)
  sprite.height = Math.ceil(size * dpr)
  const ctx = sprite.getContext('2d')!
  ctx.scale(dpr, dpr)
  ctx.translate(size / 2, size / 2)
  ctx.shadowColor = 'rgba(15, 23, 42, 0.35)'
  ctx.shadowBlur = r * 0.35
  ctx.shadowOffsetY = r * 0.12
  const body = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r)
  body.addColorStop(0, COLORS.granite)
  body.addColorStop(1, COLORS.graniteDark)
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = body
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2)
  ctx.fillStyle = COLORS.team[team]
  ctx.fill()
  sprites.set(key, sprite)
  return sprite
}

/** Draws one stone: granite body, team-colored cap and a handle showing its rotation. */
export const drawStone = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  stone: DrawableStone,
): void => {
  const c = toScreen(vp, stone)
  const r = STONE_RADIUS * vp.scale

  ctx.save()
  ctx.translate(c.x, c.y)

  if (r < 3) {
    // Too small for detail (overview): a dot in the team color.
    ctx.beginPath()
    ctx.arc(0, 0, Math.max(r, 2), 0, Math.PI * 2)
    ctx.fillStyle = COLORS.team[stone.team]
    ctx.fill()
    ctx.strokeStyle = COLORS.graniteDark
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()
    return
  }

  const dpr = ctx.getTransform().a || 1
  const sprite = bodySprite(stone.team, r, dpr)
  const size = sprite.width / dpr
  ctx.drawImage(sprite, -size / 2, -size / 2, size, size)

  // Screen y is flipped relative to world y, so a counter-clockwise world
  // rotation is a negative canvas rotation.
  ctx.rotate(-stone.angle)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)'
  ctx.beginPath()
  ctx.roundRect(-r * 0.16, -r * 0.55, r * 0.32, r * 0.9, r * 0.16)
  ctx.fill()

  ctx.restore()
}

/** Draws a polyline in world coordinates. */
export const drawPath = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  points: readonly Vec2[],
  color: string,
  dashed = false,
): void => {
  if (points.length < 2) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.lineJoin = 'round'
  if (dashed) ctx.setLineDash([5, 5])
  ctx.beginPath()
  points.forEach((p, i) => {
    const s = toScreen(vp, p)
    if (i === 0) ctx.moveTo(s.x, s.y)
    else ctx.lineTo(s.x, s.y)
  })
  ctx.stroke()
  ctx.restore()
}

export interface TrailLine {
  readonly points: readonly Vec2[]
  /** The thrown stone's trail is drawn darker than the stones it moved. */
  readonly thrown: boolean
}

/** Goal and selection markers drawn on top of the sheet. */
export interface Overlay {
  /** A target spot with its tolerance radius (m). */
  readonly spot?: { readonly pos: Vec2; readonly radius: number }
  /** A target area (guard). */
  readonly region?: Region
  /** The stone the goal is about. */
  readonly targetId?: string
  /** Stones that must not move. */
  readonly protectIds?: readonly string[]
  readonly selectedId?: string
  readonly hoverId?: string
}

export interface Scene {
  readonly stones: readonly DrawableStone[]
  /** Paths already travelled during playback (solid). */
  readonly trails?: readonly TrailLine[]
  /** Predicted path of the shot being aimed (dashed). */
  readonly preview?: readonly Vec2[]
  /** Predicted path of a suggested shot under the pointer (dashed, second color). */
  readonly altPreview?: readonly Vec2[]
  /** Where stones would end up after the previewed shot (faint). */
  readonly ghosts?: readonly DrawableStone[]
  readonly overlay?: Overlay
}

const drawRing = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  p: Vec2,
  extraPx: number,
  color: string,
  width: number,
  dash: number[] = [],
) => {
  const c = toScreen(vp, p)
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.arc(c.x, c.y, STONE_RADIUS * vp.scale + extraPx, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

const drawOverlayBelow = (ctx: CanvasRenderingContext2D, vp: Viewport, o: Overlay) => {
  if (o.region) {
    const a = toScreen(vp, { x: o.region.xMin, y: o.region.yMax })
    const b = toScreen(vp, { x: o.region.xMax, y: o.region.yMin })
    ctx.save()
    ctx.fillStyle = COLORS.goalFill
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y)
    ctx.strokeStyle = COLORS.goal
    ctx.setLineDash([6, 4])
    ctx.lineWidth = 1.5
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y)
    ctx.restore()
  }
  if (o.spot) {
    const c = toScreen(vp, o.spot.pos)
    const r = o.spot.radius * vp.scale
    ctx.save()
    ctx.fillStyle = COLORS.goalFill
    ctx.strokeStyle = COLORS.goal
    ctx.lineWidth = 1.5
    ctx.setLineDash([6, 4])
    ctx.beginPath()
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.setLineDash([])
    const k = Math.max(6, r * 0.35)
    ctx.beginPath()
    ctx.moveTo(c.x - k, c.y)
    ctx.lineTo(c.x + k, c.y)
    ctx.moveTo(c.x, c.y - k)
    ctx.lineTo(c.x, c.y + k)
    ctx.stroke()
    ctx.restore()
  }
}

const drawOverlayAbove = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  o: Overlay,
  stones: readonly DrawableStone[],
) => {
  const at = new Map(stones.map((s) => [s.id, s]))
  for (const id of o.protectIds ?? []) {
    const s = at.get(id)
    if (s) drawRing(ctx, vp, s, 3, COLORS.protect, 2.5)
  }
  const target = o.targetId && at.get(o.targetId)
  if (target) drawRing(ctx, vp, target, 4, COLORS.goal, 3)
  const hover = o.hoverId && at.get(o.hoverId)
  if (hover && hover.id !== o.selectedId) drawRing(ctx, vp, hover, 2, COLORS.hover, 2)
  const selected = o.selectedId && at.get(o.selectedId)
  if (selected) drawRing(ctx, vp, selected, 2, COLORS.selected, 2, [4, 3])
}

export const drawScene = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  view: WorldRect,
  scene: Scene,
): void => {
  drawSheet(ctx, vp, view)
  if (scene.overlay) drawOverlayBelow(ctx, vp, scene.overlay)
  if (scene.ghosts) {
    ctx.save()
    ctx.globalAlpha = 0.3
    for (const g of scene.ghosts) drawStone(ctx, vp, g)
    ctx.restore()
  }
  if (scene.altPreview) drawPath(ctx, vp, scene.altPreview, COLORS.altPreview, true)
  if (scene.preview) drawPath(ctx, vp, scene.preview, COLORS.preview, true)
  for (const t of scene.trails ?? [])
    drawPath(ctx, vp, t.points, t.thrown ? COLORS.trail : COLORS.trailHit)
  for (const stone of scene.stones) drawStone(ctx, vp, stone)
  if (scene.overlay) drawOverlayAbove(ctx, vp, scene.overlay, scene.stones)
}
