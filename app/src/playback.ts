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

/** One stone's recorded path, as parallel arrays for fast lookup during animation. */
export interface Track {
  readonly times: Float64Array
  readonly xs: Float64Array
  readonly ys: Float64Array
}

/** Precomputes the path of every stone in the given set, once per throw. */
export const buildTracks = (
  frames: readonly Frame[],
  ids: readonly string[],
): Map<string, Track> => {
  const out = new Map<string, Track>()
  for (const id of ids) {
    const t: number[] = []
    const x: number[] = []
    const y: number[] = []
    for (const f of frames) {
      const s = f.stones.find((v) => v.id === id)
      if (!s) break
      t.push(f.time)
      x.push(s.x)
      y.push(s.y)
    }
    out.set(id, { times: Float64Array.from(t), xs: Float64Array.from(x), ys: Float64Array.from(y) })
  }
  return out
}

/** The part of a track up to time t, ending exactly at the interpolated position. */
export const trackUpTo = (track: Track, t: number): Vec2[] => {
  const n = track.times.length
  const pts: Vec2[] = []
  let i = 0
  for (; i < n && track.times[i]! <= t; i++) pts.push({ x: track.xs[i]!, y: track.ys[i]! })
  if (i > 0 && i < n) {
    const a = i - 1
    const u = (t - track.times[a]!) / (track.times[i]! - track.times[a]!)
    pts.push({
      x: track.xs[a]! + (track.xs[i]! - track.xs[a]!) * u,
      y: track.ys[a]! + (track.ys[i]! - track.ys[a]!) * u,
    })
  }
  return pts
}
