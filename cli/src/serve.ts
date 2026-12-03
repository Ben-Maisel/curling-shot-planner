/**
 * JSON-lines server around the engine, so analysis code in other languages
 * (analysis/engine.py) can run simulations without reimplementing the physics.
 *
 * Each input line is one JSON request; each output line is the JSON response,
 * in order. A request is { "op": ..., ...args } or { "op": "batch", "requests": [...] }.
 *
 *   trajectory  { shot, params?, interval?, dt? }          -> Trajectory
 *   stats       { shot, params?, dt? }                     -> ShotStats
 *   speedToStop { targetY, turn?, spinRate?, params?, dt? } -> { speed }
 *   simulate    { state, shot, team, params?, dt? }        -> ShotResult without frames
 *   evaluate    { goal, state, shot, team, params?, dt? }  -> Evaluation (+ thrown stone's rest)
 *   optimize    { goal, state, team, params?, options? }   -> OptimizeResult
 *   monteCarlo  { goal, state, team, shot, noise, n, seed?, params? } -> MonteCarloResult
 *   bruteForce  { goal, state, team, params?, options? }   -> BruteForceResult
 *   defaults    {}                                         -> PhysicsParams
 *
 * Errors come back as { "error": message } on the same line.
 */
import {
  DEFAULT_PARAMS,
  bruteForce,
  evaluateShot,
  monteCarlo,
  optimize,
  shotStats,
  simulateShot,
  speedToStopAt,
  trajectory,
  type GameState,
  type Goal,
  type OptimizeOptions,
  type PhysicsParams,
  type Shot,
  type Team,
  type Turn,
} from '@curling/engine'
import { createInterface } from 'node:readline'

interface Common {
  params?: Partial<PhysicsParams>
  dt?: number
}

type Request =
  | ({ op: 'trajectory'; shot: Shot; interval?: number } & Common)
  | ({ op: 'stats'; shot: Shot } & Common)
  | ({ op: 'speedToStop'; targetY: number; turn?: Turn; spinRate?: number } & Common)
  | ({ op: 'simulate'; state: GameState; shot: Shot; team: Team } & Common)
  | ({ op: 'evaluate'; goal: Goal; state: GameState; shot: Shot; team: Team } & Common)
  | {
      op: 'monteCarlo'
      goal: Goal
      state: GameState
      team: Team
      shot: Shot
      noise: { speed: number; aim: number }
      n: number
      seed?: number
      params?: Partial<PhysicsParams>
    }
  | {
      op: 'bruteForce'
      goal: Goal
      state: GameState
      team: Team
      params?: Partial<PhysicsParams>
      options?: Parameters<typeof bruteForce>[1]
    }
  | {
      op: 'optimize'
      goal: Goal
      state: GameState
      team: Team
      params?: Partial<PhysicsParams>
      options?: Omit<OptimizeOptions, 'onProgress'>
    }
  | { op: 'defaults' }
  | { op: 'batch'; requests: Request[] }

const handle = (req: Request): unknown => {
  switch (req.op) {
    case 'trajectory':
      return trajectory(req.shot, { params: req.params, dt: req.dt, interval: req.interval })
    case 'stats':
      return shotStats(req.shot, { params: req.params, dt: req.dt })
    case 'speedToStop':
      return {
        speed: speedToStopAt(req.targetY, req.turn ?? 'cw', {
          params: req.params,
          dt: req.dt,
          spinRate: req.spinRate,
        }),
      }
    case 'simulate': {
      const { frames: _frames, ...rest } = simulateShot(req.state, req.shot, req.team, {
        params: req.params,
        dt: req.dt,
      })
      return rest
    }
    case 'evaluate': {
      const { result, ...evaluation } = evaluateShot(req.goal, req.state, req.shot, req.team, {
        params: req.params,
        dt: req.dt,
      })
      const thrown = result.final.stones.find((s) => s.id === result.thrownId)
      return { ...evaluation, rest: thrown ? thrown.pos : null }
    }
    case 'optimize':
      return optimize(
        { goal: req.goal, state: req.state, team: req.team, params: req.params },
        req.options,
      )
    case 'monteCarlo':
      return monteCarlo(
        { goal: req.goal, state: req.state, team: req.team, params: req.params },
        req.shot,
        req.noise,
        req.n,
        req.seed,
      )
    case 'bruteForce':
      return bruteForce(
        { goal: req.goal, state: req.state, team: req.team, params: req.params },
        req.options,
      )
    case 'defaults':
      return DEFAULT_PARAMS
    case 'batch':
      return req.requests.map(safe)
    default:
      throw new Error(`unknown op: ${(req as { op: string }).op}`)
  }
}

const safe = (req: Request): unknown => {
  try {
    return handle(req)
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) }
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line) => {
  if (!line.trim()) return
  let out: unknown
  try {
    out = safe(JSON.parse(line) as Request)
  } catch (e) {
    out = { error: `bad request: ${e instanceof Error ? e.message : String(e)}` }
  }
  process.stdout.write(JSON.stringify(out) + '\n')
})
