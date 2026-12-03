/** Catches render errors so a bad state shows a way out instead of a blank page. */
import { Component, type ErrorInfo, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Curling Shot Planner crashed', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex h-full items-center justify-center bg-[#0b1220] p-6">
        <div className="max-w-md space-y-3 rounded-2xl bg-[#0f1626] p-6 text-slate-200 shadow-2xl ring-1 ring-white/10">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="text-sm text-slate-400">
            The planner hit an error it couldn't recover from. Starting over usually fixes it; if it
            came from a shared link, the link may be damaged.
          </p>
          <pre className="overflow-x-auto rounded bg-black/30 p-2 text-xs text-slate-400">
            {this.state.error.message}
          </pre>
          <button
            className="rounded-lg bg-blue-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-400"
            onClick={() => {
              window.location.hash = ''
              window.location.reload()
            }}
          >
            Start over
          </button>
        </div>
      </div>
    )
  }
}
