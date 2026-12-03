/** Keyboard shortcuts and a one-paragraph summary of how the planner works. */
const SHORTCUTS: [string, string][] = [
  ['1 / 2 / 3', 'Setup, Plan, Throw'],
  ['Space', 'Throw; during a replay, play or pause'],
  ['Enter', 'Find the shot (Plan)'],
  ['Ctrl Z / Ctrl Shift Z', 'Undo / redo'],
  ['T', 'Switch the team to throw'],
  ['R', 'Random position (Setup)'],
  ['Delete', 'Remove the selected stone (Setup)'],
  ['Arrow keys', 'Nudge aim (left, right) and weight (up, down) in Throw; Shift for finer'],
  ['Esc', 'Close the replay, cancel a search, deselect'],
  ['?', 'This help'],
]

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fade-in fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-full w-full max-w-lg space-y-5 overflow-y-auto rounded-2xl bg-[#0f1626] p-6 text-slate-300 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Help"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">How it works</h2>
          <button
            className="rounded-md p-1 text-slate-500 transition hover:bg-white/10 hover:text-white"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <p className="text-sm leading-relaxed text-slate-300">
          Set up the stones, say what you want the next shot to do, and the planner searches every
          speed, aim and turn with a physics model calibrated to championship ice. With release
          error on, it ranks shots by how often they still work when the throw is slightly off (±1%
          weight, ±0.1° line), so it prefers the safe shot over the perfect one.
        </p>
        <details className="rounded-xl bg-white/[0.03] p-3 text-sm text-slate-400 ring-1 ring-white/[0.06]">
          <summary className="cursor-pointer font-medium text-slate-200">About the model</summary>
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
              <tr key={k} className="border-t border-white/[0.06]">
                <td className="py-1.5 pr-4 whitespace-nowrap">
                  <kbd className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-xs text-slate-200">
                    {k}
                  </kbd>
                </td>
                <td className="py-1.5 text-slate-400">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
