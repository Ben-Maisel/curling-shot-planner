/** Keyboard shortcuts and a one-paragraph summary of how the planner works. */
const SHORTCUTS: [string, string][] = [
  ['1 / 2 / 3', 'Setup, Plan, Throw'],
  ['Space', 'Throw; during a replay, play or pause'],
  ['Enter', 'Find the shot (Plan)'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'],
  ['T', 'Switch the team to throw'],
  ['R', 'Random position (Setup)'],
  ['Delete', 'Remove the selected stone (Setup)'],
  ['← → / ↑ ↓', 'Nudge aim / weight (Throw; Shift for finer)'],
  ['Esc', 'Close the replay, cancel a search, deselect'],
  ['?', 'This help'],
]

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/40 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-full w-full max-w-md space-y-4 overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Help"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">How it works</h2>
          <button
            className="text-slate-400 hover:text-slate-700"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <p className="text-sm leading-relaxed text-slate-600">
          Set up the stones, say what you want the next shot to do, and the planner searches every
          speed, aim and turn with a physics model calibrated to championship ice. With release
          error on, it ranks shots by how often they still work when the throw is slightly off (±1%
          weight, ±0.1° line), so it prefers the safe shot over the perfect one.
        </p>
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700">About the model</summary>
          <div className="mt-2 space-y-2 leading-relaxed">
            <p>
              Each stone slides with friction that rises slightly as it slows, curls sideways with a
              force that grows toward the end of its path, and spins down as it travels. Collisions
              exchange momentum with a measured coefficient of restitution (0.94) and some friction
              between stones.
            </p>
            <p>
              The shape of the friction and curl laws is fitted to a video-tracked draw (Jensen
              &amp; Shegelski 2004); their level to championship ice: a draw takes about 15 s
              hog-to-hog and curls about 1.2 m (Nyberg et al. 2013; Beijing 2022 timing data).
              Collisions follow high-speed camera measurements (Leung et al. 2026).
            </p>
            <p>
              Success rates assume a release error of 1% in speed and 0.1° in aim, and no sweeping,
              so they are pessimistic for draws, which sweepers rescue. Random positions follow
              where stones lie in elite mixed-doubles games (CurlIT data, CSAS 2026 Data Challenge).
            </p>
          </div>
        </details>
        <table className="w-full text-sm">
          <tbody>
            {SHORTCUTS.map(([k, v]) => (
              <tr key={k} className="border-t border-slate-100">
                <td className="py-1.5 pr-4 whitespace-nowrap">
                  <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{k}</kbd>
                </td>
                <td className="py-1.5 text-slate-600">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
