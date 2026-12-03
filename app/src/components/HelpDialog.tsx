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
