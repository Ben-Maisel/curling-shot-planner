import { distance, vec } from '@curling/engine'

// Placeholder shell for Phase 0: proves the app builds, Tailwind works,
// and the engine workspace package is importable.
export default function App() {
  const check = distance(vec(0, 0), vec(3, 4))

  return (
    <main className="flex h-full items-center justify-center bg-ice text-slate-800">
      <div className="space-y-3 text-center">
        <div className="mx-auto flex size-24 items-center justify-center rounded-full bg-house-blue">
          <div className="size-16 rounded-full bg-white">
            <div className="mx-auto mt-4 size-8 rounded-full bg-house-red" />
          </div>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Curling Shot Planner</h1>
        <p className="text-sm text-slate-500">
          Scaffold is live. Engine check: distance((0,0), (3,4)) = {check}
        </p>
      </div>
    </main>
  )
}
