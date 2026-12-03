/**
 * Draws the sheet, stones, paths and goal overlays onto a 2D canvas.
 *
 * Everything is positioned through the viewport (viewport.ts), so the same code
 * draws a vertical or a horizontal sheet. Expensive, unchanging pieces (the ice
 * texture and each team's stone body) are painted once into offscreen canvases.
 */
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
import { screenRect, toScreen, toScreenVector, type Viewport, type WorldRect } from './viewport.ts'

export const COLORS = {
  surroundInner: '#1e293b',
  surroundOuter: '#0b1220',
  iceCenter: '#f8fbfe',
  iceEdge: '#e6eff7',
  line: 'rgba(30, 58, 95, 0.78)',
  hogLine: '#c8414a',
  ring12: '#2b6cb0',
  ring8: '#ffffff',
  ring4: '#d23f4a',
  button: '#ffffff',
  team: { red: '#e04848', yellow: '#f2c94c' } satisfies Record<Team, string>,
  teamDark: { red: '#9f2a2a', yellow: '#b8901e' } satisfies Record<Team, string>,
  trail: 'rgba(15, 23, 42, 0.5)',
  trailHit: 'rgba(100, 116, 139, 0.45)',
  preview: 'rgba(37, 99, 235, 0.9)',
  altPreview: 'rgba(217, 119, 6, 0.95)',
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

/** Device pixels per CSS pixel of the current canvas transform (for offscreen sizes). */
const pixelRatio = (ctx: CanvasRenderingContext2D) => ctx.getTransform().a || 1

// --- textures ------------------------------------------------------------------

/** Deterministic pseudo-random numbers, so textures look the same every load. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

let pebble: CanvasPattern | null = null
/** Pebbled ice: faint scattered droplets, tiled. */
const pebblePattern = (ctx: CanvasRenderingContext2D): CanvasPattern | null => {
  if (pebble) return pebble
  const size = 220
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const rnd = seeded(7)
  for (let i = 0; i < 900; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 0.4 + rnd() * 1.1
    g.fillStyle =
      rnd() < 0.55
        ? `rgba(148, 163, 184, ${0.05 + rnd() * 0.08})`
        : `rgba(255, 255, 255, ${0.35 + rnd() * 0.4})`
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  pebble = ctx.createPattern(c, 'repeat')
  return pebble
}

// --- sheet ---------------------------------------------------------------------

const fillWorldRect = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  r: WorldRect,
  color: string,
) => {
  const s = screenRect(vp, r)
  ctx.fillStyle = color
  ctx.fillRect(s.x, s.y, Math.max(1, s.w), Math.max(1, s.h))
}

/** A line across the sheet at world y, `w` meters thick (at least one pixel). */
const crossLine = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  y: number,
  w: number,
  color: string,
) => {
  const half = Math.max(w, 1 / vp.scale) / 2
  fillWorldRect(
    ctx,
    vp,
    { minX: -HALF_WIDTH, maxX: HALF_WIDTH, minY: y - half, maxY: y + half },
    color,
  )
}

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
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  // The rings are painted under the ice: a thin frost over them.
  ctx.beginPath()
  ctx.arc(c.x, c.y, RING_RADII.twelveFoot * vp.scale, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'
  ctx.fill()
}

/** Draws the sheet within `view`: surround, ice, both houses and all lines. */
export const drawSheet = (ctx: CanvasRenderingContext2D, vp: Viewport, view: WorldRect): void => {
  const { width, height } = ctx.canvas
  const ratio = pixelRatio(ctx)
  const cw = width / ratio
  const ch = height / ratio
  const bg = ctx.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, Math.max(cw, ch) * 0.75)
  bg.addColorStop(0, COLORS.surroundInner)
  bg.addColorStop(1, COLORS.surroundOuter)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, cw, ch)

  const sheet = screenRect(vp, {
    minX: -HALF_WIDTH,
    maxX: HALF_WIDTH,
    minY: Math.max(view.minY, LINES.start),
    maxY: Math.min(view.maxY, LINES.end),
  })

  // Boards: a soft dark edge around the ice (layered strokes; a blur would be slow).
  for (let i = 1; i <= 6; i++) {
    ctx.strokeStyle = `rgba(0, 0, 0, ${0.09 - i * 0.012})`
    ctx.lineWidth = 2
    ctx.strokeRect(sheet.x - i * 2, sheet.y - i * 2, sheet.w + i * 4, sheet.h + i * 4)
  }

  ctx.save()
  ctx.beginPath()
  ctx.rect(sheet.x, sheet.y, sheet.w, sheet.h)
  ctx.clip()

  // Ice: brighter down the middle, where it's played most, plus pebble.
  const across =
    vp.orientation === 'vertical'
      ? ctx.createLinearGradient(sheet.x, 0, sheet.x + sheet.w, 0)
      : ctx.createLinearGradient(0, sheet.y, 0, sheet.y + sheet.h)
  across.addColorStop(0, COLORS.iceEdge)
  across.addColorStop(0.5, COLORS.iceCenter)
  across.addColorStop(1, COLORS.iceEdge)
  ctx.fillStyle = across
  ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h)
  const pattern = pebblePattern(ctx)
  if (pattern) {
    // Anchor the pebble to the ice, so it moves with the sheet when the camera pans.
    pattern.setTransform(new DOMMatrix().translate(vp.originX, vp.originY))
    ctx.fillStyle = pattern
    ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h)
  }

  drawHouse(ctx, vp, LINES.teeLine)
  drawHouse(ctx, vp, LINES.nearTeeLine)

  crossLine(ctx, vp, LINES.teeLine, LINE_WIDTH, COLORS.line)
  crossLine(ctx, vp, LINES.backLine, LINE_WIDTH, COLORS.line)
  crossLine(ctx, vp, LINES.nearTeeLine, LINE_WIDTH, COLORS.line)
  crossLine(ctx, vp, LINES.nearTeeLine - TEE_TO_BACK, LINE_WIDTH, COLORS.line)
  crossLine(ctx, vp, LINES.farHogLine, HOG_LINE_WIDTH, COLORS.hogLine)
  crossLine(ctx, vp, LINES.nearHogLine, HOG_LINE_WIDTH, COLORS.hogLine)

  // Center line, back line to back line.
  const half = Math.max(LINE_WIDTH, 1 / vp.scale) / 2
  fillWorldRect(
    ctx,
    vp,
    { minX: -half, maxX: half, minY: LINES.nearTeeLine - TEE_TO_BACK, maxY: LINES.backLine },
    COLORS.line,
  )

  // Hack: two rubber footholds.
  for (const side of [-1, 1]) {
    fillWorldRect(
      ctx,
      vp,
      {
        minX: side * 0.08 - 0.06,
        maxX: side * 0.08 + 0.06,
        minY: LINES.hack - 0.1,
        maxY: LINES.hack + 0.1,
      },
      '#1f2937',
    )
  }

  ctx.restore()

  // Side lines.
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(sheet.x, sheet.y, sheet.w, sheet.h)
}

// --- stones --------------------------------------------------------------------

/**
 * Stone bodies (shadow, speckled granite, running band, team-colored top) are
 * the same for every stone of a team at a given size, and slow to paint, so
 * each is painted once into an offscreen canvas and copied. Only the handle,
 * which rotates, is drawn each frame.
 */
const sprites = new Map<string, HTMLCanvasElement>()

const bodySprite = (team: Team, r: number, ratio: number): HTMLCanvasElement => {
  const key = `${team}|${r.toFixed(1)}|${ratio}`
  let sprite = sprites.get(key)
  if (sprite) return sprite
  if (sprites.size > 32) sprites.clear()
  const pad = Math.ceil(r * 0.7)
  const size = Math.ceil(2 * (r + pad))
  sprite = document.createElement('canvas')
  sprite.width = Math.ceil(size * ratio)
  sprite.height = Math.ceil(size * ratio)
  const g = sprite.getContext('2d')!
  g.scale(ratio, ratio)
  g.translate(size / 2, size / 2)

  // Shadow on the ice.
  g.save()
  g.shadowColor = 'rgba(15, 23, 42, 0.4)'
  g.shadowBlur = r * 0.45
  g.shadowOffsetX = r * 0.08
  g.shadowOffsetY = r * 0.16
  g.beginPath()
  g.arc(0, 0, r, 0, Math.PI * 2)
  g.fillStyle = '#5b6370'
  g.fill()
  g.restore()

  // Granite.
  const granite = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r)
  granite.addColorStop(0, '#b6bcc4')
  granite.addColorStop(0.65, '#7d8591')
  granite.addColorStop(1, '#4b5361')
  g.beginPath()
  g.arc(0, 0, r, 0, Math.PI * 2)
  g.fillStyle = granite
  g.fill()

  // Speckle.
  g.save()
  g.beginPath()
  g.arc(0, 0, r, 0, Math.PI * 2)
  g.clip()
  const rnd = seeded(team === 'red' ? 11 : 23)
  const dots = Math.min(600, Math.floor(r * r * 1.4))
  for (let i = 0; i < dots; i++) {
    const a = rnd() * Math.PI * 2
    const d = Math.sqrt(rnd()) * r
    g.fillStyle =
      rnd() < 0.6
        ? `rgba(30, 35, 45, ${0.15 + rnd() * 0.25})`
        : `rgba(240, 242, 245, ${0.2 + rnd() * 0.3})`
    g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 0.5 + rnd() * 0.8, 0.5 + rnd() * 0.8)
  }
  g.restore()

  // Running band and rim.
  g.beginPath()
  g.arc(0, 0, r * 0.9, 0, Math.PI * 2)
  g.strokeStyle = 'rgba(15, 23, 42, 0.22)'
  g.lineWidth = Math.max(0.6, r * 0.05)
  g.stroke()

  // Team-colored top, with a sheen.
  const top = g.createRadialGradient(-r * 0.22, -r * 0.25, r * 0.05, 0, 0, r * 0.64)
  top.addColorStop(0, '#ffffff')
  top.addColorStop(0.18, COLORS.team[team])
  top.addColorStop(1, COLORS.teamDark[team])
  g.beginPath()
  g.arc(0, 0, r * 0.64, 0, Math.PI * 2)
  g.fillStyle = top
  g.fill()
  g.strokeStyle = 'rgba(255, 255, 255, 0.55)'
  g.lineWidth = Math.max(0.6, r * 0.035)
  g.stroke()

  sprites.set(key, sprite)
  return sprite
}

/** Draws one stone; the handle shows its rotation. */
export const drawStone = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  stone: DrawableStone,
): void => {
  const c = toScreen(vp, stone)
  const r = STONE_RADIUS * vp.scale

  if (r < 3.5) {
    // Too small for detail (overview): a dot in the team color.
    ctx.beginPath()
    ctx.arc(c.x, c.y, Math.max(r, 2.2), 0, Math.PI * 2)
    ctx.fillStyle = COLORS.team[stone.team]
    ctx.fill()
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)'
    ctx.lineWidth = 0.8
    ctx.stroke()
    return
  }

  const ratio = pixelRatio(ctx)
  const sprite = bodySprite(stone.team, r, ratio)
  const size = sprite.width / ratio
  ctx.drawImage(sprite, c.x - size / 2, c.y - size / 2, size, size)

  // Handle: a bar across the top, oriented by the stone's world rotation.
  const dir = toScreenVector(vp, { x: Math.cos(stone.angle), y: Math.sin(stone.angle) })
  ctx.save()
  ctx.translate(c.x, c.y)
  ctx.rotate(Math.atan2(dir.y, dir.x))
  // A hard offset shadow, then the bar: no blur, which would be slow every frame.
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)'
  ctx.beginPath()
  ctx.roundRect(-r * 0.48, -r * 0.07, r * 0.95, r * 0.2, r * 0.1)
  ctx.fill()
  ctx.fillStyle = 'rgba(30, 41, 59, 0.85)'
  ctx.beginPath()
  ctx.roundRect(-r * 0.5, -r * 0.1, r * 0.95, r * 0.2, r * 0.1)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.beginPath()
  ctx.roundRect(-r * 0.46, -r * 0.08, r * 0.86, r * 0.05, r * 0.03)
  ctx.fill()
  ctx.restore()
}

// --- paths and overlays ---------------------------------------------------------

/** Draws a polyline in world coordinates. */
export const drawPath = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  points: readonly Vec2[],
  color: string,
  dashed = false,
  width = 2,
): void => {
  if (points.length < 2) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (dashed) ctx.setLineDash([6, 6])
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
    const s = screenRect(vp, {
      minX: o.region.xMin,
      maxX: o.region.xMax,
      minY: o.region.yMin,
      maxY: o.region.yMax,
    })
    ctx.save()
    ctx.fillStyle = COLORS.goalFill
    ctx.beginPath()
    ctx.roundRect(s.x, s.y, s.w, s.h, 6)
    ctx.fill()
    ctx.strokeStyle = COLORS.goal
    ctx.setLineDash([6, 4])
    ctx.lineWidth = 1.5
    ctx.stroke()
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

/**
 * The sheet only changes when the view or canvas size does, so each canvas keeps
 * its last painted sheet and copies it while nothing has moved. While the view is
 * moving (the follow camera), every frame is new, so it's painted directly; it is
 * cached once the same view is asked for twice in a row.
 */
const backgrounds = new WeakMap<
  HTMLCanvasElement,
  { key: string; image: HTMLCanvasElement | null; pending: string }
>()

const drawSheetCached = (ctx: CanvasRenderingContext2D, vp: Viewport, view: WorldRect) => {
  const canvas = ctx.canvas
  const key = [vp.orientation, vp.scale, vp.originX, vp.originY, canvas.width, canvas.height].join(
    '|',
  )
  const entry = backgrounds.get(canvas) ?? { key: '', image: null, pending: '' }
  backgrounds.set(canvas, entry)
  if (entry.key !== key) {
    if (entry.pending !== key) {
      entry.pending = key
      drawSheet(ctx, vp, view)
      return
    }
    const image = entry.image ?? document.createElement('canvas')
    image.width = canvas.width
    image.height = canvas.height
    const g = image.getContext('2d')!
    g.setTransform(ctx.getTransform())
    drawSheet(g, vp, view)
    entry.image = image
    entry.key = key
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(entry.image!, 0, 0)
  ctx.restore()
}

export const drawScene = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  view: WorldRect,
  scene: Scene,
): void => {
  drawSheetCached(ctx, vp, view)
  if (scene.overlay) drawOverlayBelow(ctx, vp, scene.overlay)
  if (scene.ghosts) {
    ctx.save()
    ctx.globalAlpha = 0.32
    for (const g of scene.ghosts) drawStone(ctx, vp, g)
    ctx.restore()
  }
  if (scene.altPreview) drawPath(ctx, vp, scene.altPreview, COLORS.altPreview, true)
  if (scene.preview) drawPath(ctx, vp, scene.preview, COLORS.preview, true)
  for (const t of scene.trails ?? [])
    drawPath(
      ctx,
      vp,
      t.points,
      t.thrown ? COLORS.trail : COLORS.trailHit,
      false,
      t.thrown ? 2.5 : 2,
    )
  for (const stone of scene.stones) drawStone(ctx, vp, stone)
  if (scene.overlay) drawOverlayAbove(ctx, vp, scene.overlay, scene.stones)
}
