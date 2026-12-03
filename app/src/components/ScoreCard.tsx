/** The score as the end stands, and what the last throw did. */
import { score } from '@curling/engine'
import { shownPosition, useApp } from '../state/store.ts'
import { stoneName, TEAM_DOT, TEAM_LABEL } from './names.ts'

const REMOVAL = { side: 'hit the side line', back: 'went through the back', hog: 'was hogged' }

export function ScoreCard() {
  const position = useApp(shownPosition)
  const last = useApp((s) => s.lastResult)
  const playing = useApp((s) => s.playback !== null && s.playback.t < s.playback.result.duration)
  const now = score(position)

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {now.team && <span className={`size-3 rounded-full ${TEAM_DOT[now.team]}`} />}
        <span className="text-lg font-semibold text-slate-800">
          {now.team ? `${TEAM_LABEL[now.team]} lies ${now.points}` : 'Nothing in the house'}
        </span>
      </div>
      {last && !playing && (
        <ul className="space-y-0.5 text-xs text-slate-500">
          <li>
            Last throw: {last.duration.toFixed(1)} s, {last.collisions.length} hit
            {last.collisions.length === 1 ? '' : 's'}
          </li>
          {last.removed.map((r) => (
            <li key={r.id}>
              {r.id === last.thrownId ? 'The thrown stone' : stoneName(r.id)} {REMOVAL[r.reason]}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
