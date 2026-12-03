import {
  HALF_WIDTH,
  LINES,
  RING_RADII,
  STONE_RADIUS,
  TEE_TO_BACK,
  inch,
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
  preview: 'rgba(47, 111, 179, 0.9)',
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
  ctx.fillStyle = COLORS.team[stone.team]
  ctx.fill()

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

export interface Scene {
  readonly stones: readonly DrawableStone[]
  /** Path already travelled by the thrown stone (solid). */
  readonly trail?: readonly Vec2[]
  /** Predicted path of the shot being aimed (dashed). */
  readonly preview?: readonly Vec2[]
}

export const drawScene = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  view: WorldRect,
  scene: Scene,
): void => {
  drawSheet(ctx, vp, view)
  if (scene.preview) drawPath(ctx, vp, scene.preview, COLORS.preview, true)
  if (scene.trail) drawPath(ctx, vp, scene.trail, COLORS.trail)
  for (const stone of scene.stones) drawStone(ctx, vp, stone)
}
