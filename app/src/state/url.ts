/**
 * Shareable links: the position, the team to throw and the goal, packed into
 * the URL hash. Coordinates are stored in centimeters; stones are renumbered on
 * load (red-1, red-2, …), so goal references are stored as indices.
 */
import { restingStone, type GameState, type Stone, type Team, type Vec2 } from '@curling/engine'
import { GOAL_KINDS, type GoalKind, type GoalSpec } from './goal.ts'

export interface Shared {
  readonly state: GameState
  readonly team: Team
  readonly goal: GoalSpec
}

interface Packed {
  v: 1
  /** Flat list: team code, x (cm), y (cm), team code, … */
  s: (string | number)[]
  t: 'r' | 'y'
  g: { k: GoalKind; sp?: [number, number]; st?: number; p?: number; pr?: number[] }
}

const code = (t: Team) => (t === 'red' ? 'r' : 'y')
const team = (c: unknown): Team | null => (c === 'r' ? 'red' : c === 'y' ? 'yellow' : null)
const cm = (m: number) => Math.round(m * 100)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

const toBase64Url = (s: string) =>
  btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const fromBase64Url = (s: string) => atob(s.replaceAll('-', '+').replaceAll('_', '/'))

export const encodeShared = ({ state, team: t, goal }: Shared): string => {
  const index = new Map(state.stones.map((s, i) => [s.id, i]))
  const packed: Packed = {
    v: 1,
    s: state.stones.flatMap((s) => [code(s.team), cm(s.pos.x), cm(s.pos.y)]),
    t: code(t),
    g: { k: goal.kind },
  }
  if (goal.spot) packed.g.sp = [cm(goal.spot.x), cm(goal.spot.y)]
  if (goal.stoneId !== undefined && index.has(goal.stoneId)) packed.g.st = index.get(goal.stoneId)
  if (goal.points !== undefined) packed.g.p = goal.points
  const pr = goal.protect.flatMap((id) => (index.has(id) ? [index.get(id)!] : []))
  if (pr.length) packed.g.pr = pr
  return toBase64Url(JSON.stringify(packed))
}

/** Parses a hash produced by `encodeShared`; null if it isn't one. */
export const decodeShared = (hash: string): Shared | null => {
  try {
    const p = JSON.parse(fromBase64Url(hash.replace(/^#/, ''))) as Partial<Packed>
    if (p.v !== 1 || !Array.isArray(p.s) || p.s.length % 3 !== 0) return null
    const t = team(p.t)
    if (!t || !p.g || !(p.g.k in GOAL_KINDS)) return null

    const counters: Record<Team, number> = { red: 0, yellow: 0 }
    const stones: Stone[] = []
    for (let i = 0; i < p.s.length; i += 3) {
      const st = team(p.s[i])
      const x = p.s[i + 1]
      const y = p.s[i + 2]
      if (!st || !num(x) || !num(y)) return null
      stones.push(restingStone(`${st}-${++counters[st]}`, st, { x: x / 100, y: y / 100 }))
    }
    const id = (i: unknown) => (num(i) ? stones[i]?.id : undefined)
    const sp = p.g.sp
    const spot: Vec2 | undefined =
      Array.isArray(sp) && num(sp[0]) && num(sp[1]) ? { x: sp[0] / 100, y: sp[1] / 100 } : undefined
    return {
      state: { stones },
      team: t,
      goal: {
        kind: p.g.k,
        spot,
        stoneId: id(p.g.st),
        points: num(p.g.p) ? p.g.p : undefined,
        protect: (Array.isArray(p.g.pr) ? p.g.pr : []).flatMap((i) => id(i) ?? []),
      },
    }
  } catch {
    return null
  }
}
