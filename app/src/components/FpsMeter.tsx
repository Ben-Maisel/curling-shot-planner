/**
 * With ?fps in the URL: a small meter showing frames per second and the slowest
 * frame in the last second, for checking replay smoothness on a given machine.
 */
import { useEffect, useState } from 'react'

export function FpsMeter() {
  const [stats, setStats] = useState({ fps: 0, worst: 0 })
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let frames = 0
    let worst = 0
    let windowStart = last
    const tick = (now: number) => {
      frames++
      worst = Math.max(worst, now - last)
      last = now
      if (now - windowStart >= 1000) {
        setStats({
          fps: Math.round((frames * 1000) / (now - windowStart)),
          worst: Math.round(worst),
        })
        frames = 0
        worst = 0
        windowStart = now
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="pointer-events-none fixed top-16 left-4 z-50 rounded-md bg-black/80 px-2 py-1 font-mono text-[11px] text-emerald-300">
      {stats.fps} fps · worst {stats.worst} ms
    </div>
  )
}
