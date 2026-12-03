/**
 * Plan state shared by the plan panel and the panel's pinned action bar: the
 * search, its results for the current position and goal, the chosen
 * suggestion and its forgiveness map.
 */
import type { Candidate } from '@curling/engine'
import { createContext, useContext, useState } from 'react'
import { goalProblem, toEngineGoal } from '../state/goal.ts'
import { shownPosition, useApp } from '../state/store.ts'
import { useForgiveness } from '../solver/useForgiveness.ts'
import { useSolver } from '../solver/useSolver.ts'

export function usePlanState() {
  const position = useApp((s) => s.position)
  const team = useApp((s) => s.team)
  const goal = useApp((s) => s.goal)
  const loadShot = useApp((s) => s.loadShot)
  const shown = useApp(shownPosition)

  const solver = useSolver()
  const forgiveness = useForgiveness()
  const [robust, setRobust] = useState(true)
  const [picked, setPicked] = useState<number | null>(null)
  const [solvedFor, setSolvedFor] = useState<unknown[] | null>(null)

  const status = solver.status
  const running = status.state === 'running'
  const fresh =
    status.state === 'done' &&
    solvedFor !== null &&
    solvedFor[0] === position &&
    solvedFor[1] === team &&
    solvedFor[2] === goal
  // Suggestions for an older position or goal no longer apply.
  const candidates = fresh && status.state === 'done' ? status.result.candidates : null
  const chosen = fresh ? picked : null
  const problem =
    shown !== position ? 'Wait for the replay to finish.' : goalProblem(goal, position, team)

  const run = () => {
    if (problem) return
    setPicked(null)
    forgiveness.reset()
    setSolvedFor([position, team, goal])
    solver.solve(
      { state: position, team, goal: toEngineGoal(goal, position, team) },
      { noise: robust ? undefined : null },
    )
  }

  const pick = (c: Candidate, i: number) => {
    setPicked(i)
    loadShot(c.shot)
    forgiveness.compute({ state: position, team, goal: toEngineGoal(goal, position, team) }, c.shot)
  }

  return {
    status,
    running,
    progress: status.state === 'running' ? status.progress : 0,
    error: status.state === 'error' ? status.message : null,
    result: fresh && status.state === 'done' ? status.result : null,
    candidates,
    chosen,
    problem,
    robust,
    setRobust,
    run,
    cancel: solver.cancel,
    pick,
    forgiveness: forgiveness.status,
  }
}

export type Plan = ReturnType<typeof usePlanState>

export const PlanContext = createContext<Plan | null>(null)

export const usePlan = (): Plan => {
  const plan = useContext(PlanContext)
  if (!plan) throw new Error('usePlan needs a PlanProvider')
  return plan
}
