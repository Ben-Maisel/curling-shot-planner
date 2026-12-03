/**
 * App state (Zustand): the position with undo/redo, the mode, the shot being
 * aimed, the goal, and playback of the last throw.
 *
 * Throwing commits the final position to history immediately; playback is a
 * view over the recorded frames that can be scrubbed and replayed until the
 * next edit. Undo returns to the position before the throw.
 */
import {
  STONES_PER_TEAM,
  canPlace,
  nextStoneId,
  restingStone,
  simulateShot,
  type GameState,
  type Shot,
  type ShotResult,
  type Team,
  type Turn,
  type Vec2,
} from '@curling/engine'
import { create } from 'zustand'
import { DEFAULT_GOAL, type GoalSpec } from './goal.ts'

export type Mode = 'setup' | 'plan' | 'throw'

export interface ShotInput {
  readonly speed: number
  readonly aimDeg: number
  readonly turn: Turn
}

export interface Playback {
  /** The position before the throw: what the score and goal refer to until the replay ends. */
  readonly before: GameState
  readonly result: ShotResult
  /** Simulation time being shown (s). */
  readonly t: number
  readonly playing: boolean
}

interface Snapshot {
  readonly position: GameState
  readonly angles: Readonly<Record<string, number>>
}

export const RATES = [0.25, 0.5, 1, 2, 4, 8] as const
export type Rate = (typeof RATES)[number]

const HISTORY_LIMIT = 200

export interface AppState {
  readonly position: GameState
  readonly angles: Readonly<Record<string, number>>
  readonly past: readonly Snapshot[]
  readonly future: readonly Snapshot[]

  readonly mode: Mode
  /** The team throwing next. */
  readonly team: Team
  /** The team of stones placed in setup mode. */
  readonly placeTeam: Team
  readonly selectedId: string | null
  /** Position before a drag started, so the whole drag is one undo step. */
  readonly dragFrom: Snapshot | null

  readonly shot: ShotInput
  /** In Plan mode, the aimed shot is drawn only once a suggestion has been loaded into it. */
  readonly suggestionLoaded: boolean
  readonly goal: GoalSpec
  /** A suggested shot under the pointer, previewed on the sheet. */
  readonly hoverShot: Shot | null

  readonly rate: Rate
  readonly playback: Playback | null
  readonly lastResult: ShotResult | null

  setMode(mode: Mode): void
  setTeam(team: Team): void
  setPlaceTeam(team: Team): void
  select(id: string | null): void
  setShot(shot: Partial<ShotInput>): void
  loadShot(shot: Shot): void
  setGoal(goal: GoalSpec): void
  setHoverShot(shot: Shot | null): void
  setRate(rate: Rate): void

  /** Replaces the position as one undoable step. */
  commit(position: GameState, angles?: Record<string, number>): void
  /** Loads a position (preset, random, link) with a goal and team. Undoable. */
  load(position: GameState, team: Team, goal: GoalSpec): void
  placeStone(pos: Vec2): boolean
  startDrag(): void
  dragStone(id: string, pos: Vec2): boolean
  endDrag(): void
  removeStone(id: string): void
  undo(): void
  redo(): void

  throwShot(): void
  setPlaybackTime(t: number): void
  togglePlay(): void
  endPlayback(): void
}

const toShot = (s: ShotInput): Shot => ({
  speed: s.speed,
  angle: (s.aimDeg * Math.PI) / 180,
  turn: s.turn,
})

export const currentShot = (s: Pick<AppState, 'shot'>): Shot => toShot(s.shot)

/**
 * The position the score, goal and panels describe: until a replay reaches the
 * end, the one before the throw (the new position is already committed).
 */
export const shownPosition = (s: Pick<AppState, 'position' | 'playback'>): GameState =>
  s.playback && s.playback.t < s.playback.result.duration ? s.playback.before : s.position

export const useApp = create<AppState>()((set, get) => {
  const snapshot = (): Snapshot => ({ position: get().position, angles: get().angles })

  /** Pushes the current position to history and applies `next`. */
  const push = (next: Partial<AppState>) =>
    set((s) => ({
      past: [...s.past, snapshot()].slice(-HISTORY_LIMIT),
      future: [],
      playback: null,
      lastResult: null,
      suggestionLoaded: false,
      ...next,
    }))

  return {
    position: { stones: [] },
    angles: {},
    past: [],
    future: [],
    mode: 'plan',
    team: 'red',
    placeTeam: 'yellow',
    selectedId: null,
    dragFrom: null,
    shot: { speed: 1.95, aimDeg: -2.4, turn: 'cw' },
    suggestionLoaded: false,
    goal: DEFAULT_GOAL,
    hoverShot: null,
    rate: 2,
    playback: null,
    lastResult: null,

    setMode: (mode) => set({ mode, selectedId: null, hoverShot: null }),
    setTeam: (team) => set({ team }),
    setPlaceTeam: (placeTeam) => set({ placeTeam }),
    select: (selectedId) => set({ selectedId }),
    setShot: (shot) => set((s) => ({ shot: { ...s.shot, ...shot } })),
    loadShot: (shot) =>
      set({
        shot: { speed: shot.speed, aimDeg: (shot.angle * 180) / Math.PI, turn: shot.turn },
        suggestionLoaded: true,
      }),
    setGoal: (goal) => set({ goal, suggestionLoaded: false }),
    setHoverShot: (hoverShot) => set({ hoverShot }),
    setRate: (rate) => set({ rate }),

    commit: (position, angles = {}) => push({ position, angles }),

    load: (position, team, goal) =>
      push({ position, angles: {}, team, goal, selectedId: null, hoverShot: null }),

    placeStone: (pos) => {
      const { position, placeTeam } = get()
      const count = position.stones.filter((s) => s.team === placeTeam).length
      if (count >= STONES_PER_TEAM || !canPlace(position, pos)) return false
      const id = nextStoneId(position, placeTeam)
      push({
        position: { stones: [...position.stones, restingStone(id, placeTeam, pos)] },
        selectedId: id,
      })
      return true
    },

    startDrag: () => set({ dragFrom: snapshot(), playback: null, lastResult: null }),

    dragStone: (id, pos) => {
      const { position } = get()
      if (!canPlace(position, pos, id)) return false
      set({
        position: {
          stones: position.stones.map((s) => (s.id === id ? { ...s, pos } : s)),
        },
      })
      return true
    },

    endDrag: () => {
      const { dragFrom, position } = get()
      if (dragFrom && dragFrom.position !== position)
        set((s) => ({ past: [...s.past, dragFrom].slice(-HISTORY_LIMIT), future: [] }))
      set({ dragFrom: null })
    },

    removeStone: (id) => {
      const { position, selectedId } = get()
      if (!position.stones.some((s) => s.id === id)) return
      push({
        position: { stones: position.stones.filter((s) => s.id !== id) },
        selectedId: selectedId === id ? null : selectedId,
      })
    },

    undo: () => {
      const { past } = get()
      const prev = past.at(-1)
      if (!prev) return
      set((s) => ({
        past: s.past.slice(0, -1),
        future: [snapshot(), ...s.future],
        position: prev.position,
        angles: prev.angles,
        playback: null,
        lastResult: null,
        selectedId: null,
      }))
    },

    redo: () => {
      const { future } = get()
      const next = future[0]
      if (!next) return
      set((s) => ({
        past: [...s.past, snapshot()],
        future: s.future.slice(1),
        position: next.position,
        angles: next.angles,
        playback: null,
        lastResult: null,
        selectedId: null,
      }))
    },

    throwShot: () => {
      const { position, team, shot } = get()
      const result = simulateShot(position, toShot(shot), team, { frameInterval: 1 / 60 })
      push({ position: result.final, angles: result.angles, selectedId: null, hoverShot: null })
      set({ playback: { before: position, result, t: 0, playing: true }, lastResult: result })
    },

    setPlaybackTime: (t) =>
      set((s) =>
        s.playback
          ? { playback: { ...s.playback, t: Math.max(0, Math.min(t, s.playback.result.duration)) } }
          : {},
      ),

    togglePlay: () =>
      set((s) => {
        if (!s.playback) return {}
        const atEnd = s.playback.t >= s.playback.result.duration
        return {
          playback: {
            ...s.playback,
            playing: !s.playback.playing,
            t: atEnd && !s.playback.playing ? 0 : s.playback.t,
          },
        }
      }),

    endPlayback: () => set({ playback: null }),
  }
})
