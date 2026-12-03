/** Provides the shared plan state (see usePlan.ts) to the panel and its action bar. */
import type { ReactNode } from 'react'
import { PlanContext, usePlanState } from './usePlan.ts'

export function PlanProvider({ children }: { children: ReactNode }) {
  const plan = usePlanState()
  return <PlanContext.Provider value={plan}>{children}</PlanContext.Provider>
}
