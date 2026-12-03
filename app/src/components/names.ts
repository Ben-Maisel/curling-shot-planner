/** Display names for teams and stones. */
export const TEAM_LABEL = { red: 'Red', yellow: 'Yellow' } as const
export const TEAM_DOT = { red: 'bg-team-red', yellow: 'bg-team-yellow' } as const

/** "red-3" → "Red 3"; other ids are shown as they are. */
export const stoneName = (id: string): string => {
  const m = /^(red|yellow)-(\d+)$/.exec(id)
  return m ? `${TEAM_LABEL[m[1] as 'red' | 'yellow']} ${m[2]}` : id
}
