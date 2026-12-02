import {
  HALF_WIDTH,
  LINES,
  RING_RADII,
  STONE_RADIUS,
  inch,
  type GameState,
  type Stone,
  type Team,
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
} as const

/** The target end of the sheet: from just short of the far hog line to the backboard. */
export const HOUSE_END_VIEW: WorldRect = {
  minX: -HALF_WIDTH,
  maxX: HALF_WIDTH,
  minY: LINES.farHogLine - 0.6,
  maxY: LINES.end,
}

const LINE_WIDTH = inch(0.5) // tee, back and center lines are 1/2 in wide
const HOG_LINE_WIDTH = inch(4)

/** Draws the sheet: surround, ice, house and lines. */
export const drawSheet = (ctx: CanvasRenderingContext2D, vp: Viewport, view: WorldRect): void => {
  const { width, height } = ctx.canvas
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = COLORS.surround
  ctx.fillRect(0, 0, width, height)
  ctx.restore()

  // Ice
  const topLeft = toScreen(vp, { x: -HALF_WIDTH, y: view.maxY })
  const sheetW = 2 * HALF_WIDTH * vp.scale
  const sheetH = (view.maxY - view.minY) * vp.scale
  ctx.fillStyle = COLORS.ice
  ctx.fillRect(topLeft.x, topLeft.y, sheetW, sheetH)

  // House rings, largest first
  const button = toScreen(vp, { x: 0, y: 0 })
  const rings: [number, string][] = [
    [RING_RADII.twelveFoot, COLORS.ring12],
    [RING_RADII.eightFoot, COLORS.ring8],
    [RING_RADII.fourFoot, COLORS.ring4],
    [RING_RADII.button, COLORS.button],
  ]
  for (const [r, color] of rings) {
    ctx.beginPath()
    ctx.arc(button.x, button.y, r * vp.scale, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }

  // Lines across the sheet
  const hLine = (y: number, w: number, color: string) => {
    const s = toScreen(vp, { x: -HALF_WIDTH, y })
    const px = Math.max(1, w * vp.scale)
    ctx.fillStyle = color
    ctx.fillRect(s.x, s.y - px / 2, sheetW, px)
  }
  hLine(LINES.teeLine, LINE_WIDTH, COLORS.line)
  hLine(LINES.backLine, LINE_WIDTH, COLORS.line)
  hLine(LINES.farHogLine, HOG_LINE_WIDTH, COLORS.hogLine)

  // Center line: from the hog line through the house to the end of the view
  const cTop = toScreen(vp, { x: 0, y: view.maxY })
  const cBottom = toScreen(vp, { x: 0, y: view.minY })
  const cw = Math.max(1, LINE_WIDTH * vp.scale)
  ctx.fillStyle = COLORS.line
  ctx.fillRect(cTop.x - cw / 2, cTop.y, cw, cBottom.y - cTop.y)

  // Side lines
  ctx.strokeStyle = COLORS.line
  ctx.lineWidth = 1
  ctx.strokeRect(topLeft.x, topLeft.y, sheetW, sheetH)
}

/** Draws one stone: granite body, team-colored handle cap and handle. */
export const drawStone = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  stone: Stone,
  rotation = 0,
): void => {
  const c = toScreen(vp, stone.pos)
  const r = STONE_RADIUS * vp.scale

  ctx.save()
  ctx.translate(c.x, c.y)

  // Shadow + granite body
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

  // Team-colored cap
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2)
  ctx.fillStyle = COLORS.team[stone.team]
  ctx.fill()

  // Handle (rotates with the stone)
  ctx.rotate(rotation)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)'
  ctx.beginPath()
  ctx.roundRect(-r * 0.16, -r * 0.55, r * 0.32, r * 0.9, r * 0.16)
  ctx.fill()

  ctx.restore()
}

export const drawState = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  view: WorldRect,
  state: GameState,
): void => {
  drawSheet(ctx, vp, view)
  for (const stone of state.stones) drawStone(ctx, vp, stone)
}
