/**
 * The house end of the sheet: what's drawn (stones, playback, previews, goal
 * overlay) and what clicking does in each mode.
 *
 *   Setup: click empty ice to place a stone, drag to move, right-click to remove.
 *   Plan:  click a stone to target it, click the ice to set a spot,
 *          shift-click a stone to protect it.
 */
import {
  DRAW_TOLERANCE,
  SHOOTER_TOLERANCE,
  STONE_RADIUS,
  distance,
  simulateShot,
  type GameState,
  type Shot,
  type Team,
  type Vec2,
} from '@curling/engine'
import { useMemo, useRef, useState } from 'react'
import { buildTracks, pathOf, sampleFrames, trackUpTo } from '../playback.ts'
import {
  HOUSE_END_VIEW,
  type DrawableStone,
  type Overlay,
  type Scene,
} from '../render/drawSheet.ts'
import type { Orientation, WorldRect } from '../render/viewport.ts'
import { GOAL_KINDS, guardRegion, resolveGoal } from '../state/goal.ts'
import { currentShot, shownPosition, useApp } from '../state/store.ts'
import { SheetCanvas, type SheetPointer } from './SheetCanvas.tsx'

const stonesAtRest = (
  state: GameState,
  angles: Readonly<Record<string, number>>,
): DrawableStone[] =>
  state.stones.map((s) => ({
    id: s.id,
    team: s.team,
    x: s.pos.x,
    y: s.pos.y,
    angle: angles[s.id] ?? 0,
  }))

type Prediction = { path: Vec2[]; ghosts: DrawableStone[] }

/**
 * Recent predictions, so the house view and the whole-sheet strip share one
 * simulation per change instead of each running their own.
 */
const predictions = new WeakMap<GameState, Map<string, Prediction>>()

/** Path of the thrown stone, plus faint stones where everything that moves would stop. */
const predict = (state: GameState, shot: Shot, team: Team): Prediction => {
  const key = `${team}|${shot.speed}|${shot.angle}|${shot.turn}|${shot.spinRate ?? ''}`
  let cache = predictions.get(state)
  if (!cache) predictions.set(state, (cache = new Map()))
  const hit = cache.get(key)
  if (hit) return hit
  if (cache.size > 8) cache.clear()
  const p = simulatePrediction(state, shot, team)
  cache.set(key, p)
  return p
}

const simulatePrediction = (state: GameState, shot: Shot, team: Team): Prediction => {
  const r = simulateShot(state, shot, team, { frameInterval: 0.1 })
  const before = new Map(state.stones.map((s) => [s.id, s.pos]))
  const ghosts: DrawableStone[] = r.final.stones
    .filter((s) => {
      const b = before.get(s.id)
      return !b || distance(b, s.pos) > 0.01
    })
    .map((s) => ({ id: s.id, team: s.team, x: s.pos.x, y: s.pos.y, angle: r.angles[s.id] ?? 0 }))
  return { path: pathOf(r.frames!, r.thrownId), ghosts }
}

/**
 * `overview`: the whole-sheet strip, which shows the same scene but takes no input
 * and skips the goal overlay.
 */
export function HouseView({
  view,
  overview = false,
  orientation = 'vertical',
}: {
  view?: WorldRect
  overview?: boolean
  orientation?: Orientation
}) {
  const position = useApp((s) => s.position)
  const angles = useApp((s) => s.angles)
  const mode = useApp((s) => s.mode)
  const team = useApp((s) => s.team)
  const shotInput = useApp((s) => s.shot)
  const goal = useApp((s) => s.goal)
  const hoverShot = useApp((s) => s.hoverShot)
  // Only the recorded throw, not the replay time: frames are drawn by the canvas's own
  // animation loop, so the replay doesn't re-render React sixty times a second.
  const result = useApp((s) => s.playback?.result ?? null)
  const suggestionLoaded = useApp((s) => s.suggestionLoaded)
  const selectedId = useApp((s) => s.selectedId)

  const [hoverId, setHoverId] = useState<string | null>(null)
  const drag = useRef<{ id: string; offset: Vec2 } | null>(null)
  const [dragging, setDragging] = useState(false)

  const shown = useApp(shownPosition)
  const resolved = useMemo(() => resolveGoal(goal, shown, team), [goal, shown, team])

  const previews = useMemo(() => {
    if (result || mode === 'setup') return null
    // While a suggestion is hovered, show only its path, not the one being aimed.
    if (hoverShot) return { main: null, alt: predict(position, hoverShot, team) }
    if (mode === 'plan' && !suggestionLoaded) return null
    return { main: predict(position, currentShot({ shot: shotInput }), team), alt: null }
  }, [result, mode, position, shotInput, team, hoverShot, suggestionLoaded])

  const overlay: Overlay = useMemo(() => {
    let overlay: Overlay = { selectedId: mode === 'setup' ? (selectedId ?? undefined) : undefined }
    if (hoverId) overlay = { ...overlay, hoverId }
    if (mode === 'plan' && !overview) {
      const info = GOAL_KINDS[resolved.kind]
      const spotRadius = resolved.kind === 'hitRoll' ? SHOOTER_TOLERANCE : DRAW_TOLERANCE
      overlay = {
        ...overlay,
        targetId: resolved.stoneId,
        protectIds: resolved.protect,
        region: resolved.kind === 'guard' && resolved.spot ? guardRegion(resolved.spot) : undefined,
        spot:
          info.usesSpot && resolved.spot && resolved.kind !== 'guard'
            ? { pos: resolved.spot, radius: spotRadius }
            : undefined,
      }
    }

    return overlay
  }, [mode, overview, resolved, selectedId, hoverId])

  const base = view ?? HOUSE_END_VIEW

  const scene: Scene = useMemo(
    () => ({
      stones: stonesAtRest(position, angles),
      preview: previews?.main?.path,
      ghosts: (previews?.alt ?? previews?.main)?.ghosts,
      altPreview: previews?.alt?.path,
      overlay,
    }),
    [position, angles, previews, overlay],
  )

  // The replay, as a function of time. Paths are precomputed once per throw.
  // The house view follows the thrown stone down the sheet, keeping it a little
  // behind the middle of the view, and settles on the house as it arrives.
  const animate = useMemo(() => {
    if (!result?.frames) return undefined
    const frames = result.frames
    const thrownId = result.thrownId
    const first = new Map(frames[0]!.stones.map((st) => [st.id, st]))
    const last = new Map(frames.at(-1)!.stones.map((st) => [st.id, st]))
    const moved = [...first.keys()].filter((id) => {
      const a = first.get(id)!
      const b = last.get(id)
      return id === thrownId || !b || Math.hypot(a.x - b.x, a.y - b.y) > 0.005
    })
    const tracks = buildTracks(frames, moved)
    const lead = 0.45 * (base.maxY - base.minY)
    return (t: number) => {
      const stones = sampleFrames(frames, t)
      const thrown = stones.find((st) => st.id === thrownId)
      const shift =
        !overview && thrown && thrown.y - lead < base.minY ? thrown.y - lead - base.minY : 0
      return {
        scene: {
          stones,
          trails: moved.map((id) => ({
            points: trackUpTo(tracks.get(id)!, t),
            thrown: id === thrownId,
          })),
          overlay,
        },
        view: shift ? { ...base, minY: base.minY + shift, maxY: base.maxY + shift } : base,
      }
    }
  }, [result, overlay, base, overview])

  /** The stone under the pointer, with a minimum on-screen target size. */
  const stoneAt = (p: Vec2, scale: number) => {
    const reach = Math.max(STONE_RADIUS, 12 / scale)
    let best: { id: string; d: number; pos: Vec2 } | null = null
    for (const s of position.stones) {
      const d = distance(s.pos, p)
      if (d <= reach && (!best || d < best.d)) best = { id: s.id, d, pos: s.pos }
    }
    return best
  }

  const onPointer = (e: SheetPointer) => {
    const app = useApp.getState()
    const hit = stoneAt(e.world, e.scale)

    if (e.type === 'move' && !drag.current) setHoverId(hit?.id ?? null)
    if (e.type === 'leave') setHoverId(null)

    if (mode === 'setup') {
      if (e.type === 'down') {
        if (hit) {
          app.select(hit.id)
          app.startDrag()
          setDragging(true)
          drag.current = {
            id: hit.id,
            offset: { x: hit.pos.x - e.world.x, y: hit.pos.y - e.world.y },
          }
        } else {
          app.endPlayback()
          if (!app.placeStone(e.world)) app.select(null)
        }
      } else if (e.type === 'move' && drag.current) {
        const { id, offset } = drag.current
        app.dragStone(id, { x: e.world.x + offset.x, y: e.world.y + offset.y })
      } else if ((e.type === 'up' || e.type === 'leave') && drag.current) {
        drag.current = null
        setDragging(false)
        app.endDrag()
      } else if (e.type === 'context' && hit) {
        app.removeStone(hit.id)
      }
      return
    }

    if (mode === 'plan' && e.type === 'down') {
      const g = app.goal
      const info = GOAL_KINDS[g.kind]
      if (hit && e.shiftKey) {
        const protect = g.protect.includes(hit.id)
          ? g.protect.filter((id) => id !== hit.id)
          : [...g.protect, hit.id]
        app.setGoal({ ...g, protect })
      } else if (hit && info.needsStone) {
        app.setGoal({ ...g, stoneId: hit.id, protect: g.protect.filter((id) => id !== hit.id) })
      } else if (info.usesSpot) {
        app.setGoal({ ...g, spot: e.world })
      }
    }
  }

  const cursor =
    mode === 'setup'
      ? hoverId
        ? 'grab'
        : 'copy'
      : mode === 'plan'
        ? hoverId || GOAL_KINDS[goal.kind].usesSpot
          ? 'pointer'
          : 'default'
        : 'default'

  return (
    <SheetCanvas
      scene={scene}
      view={base}
      animate={animate}
      time={replayTime}
      orientation={orientation}
      label={overview ? 'Whole sheet overview' : 'House end of the sheet'}
      onPointer={overview ? undefined : onPointer}
      cursor={dragging ? 'grabbing' : cursor}
    />
  )
}

const replayTime = () => useApp.getState().playback?.t ?? 0
