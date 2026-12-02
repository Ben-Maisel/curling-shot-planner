import type { Frame, Vec2 } from '@curling/engine'
import type { DrawableStone } from './render/drawSheet.ts'

/** Index of the last frame at or before time t (frames are sorted by time). */
const frameIndexAt = (frames: readonly Frame[], t: number): number => {
  let lo = 0
  let hi = frames.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (frames[mid]!.time <= t) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Stone positions at time t, linearly interpolated between recorded frames. */
export const sampleFrames = (frames: readonly Frame[], t: number): DrawableStone[] => {
  const i = frameIndexAt(frames, t)
  const a = frames[i]!
  const b = frames[i + 1]
  if (!b) return [...a.stones]
  const u = (t - a.time) / (b.time - a.time)
  const next = new Map(b.stones.map((s) => [s.id, s]))
  // Stones missing from the next frame were removed: draw them until they're gone.
  return a.stones.map((s) => {
    const n = next.get(s.id)
    if (!n) return s
    return {
      id: s.id,
      team: s.team,
      x: s.x + (n.x - s.x) * u,
      y: s.y + (n.y - s.y) * u,
      angle: s.angle + (n.angle - s.angle) * u,
    }
  })
}

/** Path of one stone through the frames, up to time t (or all of it). */
export const pathOf = (frames: readonly Frame[], id: string, t = Infinity): Vec2[] => {
  const points: Vec2[] = []
  for (const f of frames) {
    if (f.time > t) break
    const s = f.stones.find((x) => x.id === id)
    if (s) points.push({ x: s.x, y: s.y })
  }
  if (Number.isFinite(t)) {
    const now = sampleFrames(frames, t).find((x) => x.id === id)
    if (now) points.push({ x: now.x, y: now.y })
  }
  return points
}
