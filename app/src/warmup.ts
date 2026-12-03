/**
 * The engine also runs on the main thread (previews, weight hints), and the first
 * runs there are slow until the JavaScript engine optimizes them: the first
 * switch to Throw took over a second. Run a few short simulations in idle time
 * after load, one per idle slot, so that cost is paid before anyone clicks.
 */
import { restingStone, shotStats, simulateShot, vec } from '@curling/engine'

const POSITION = {
  stones: [
    restingStone('red-1', 'red', vec(0.2, 0.3)),
    restingStone('yellow-1', 'yellow', vec(-0.3, -0.4)),
    restingStone('yellow-2', 'yellow', vec(0.6, -3.2)),
  ],
}

const idle = (fn: () => void) =>
  'requestIdleCallback' in window
    ? window.requestIdleCallback(fn, { timeout: 2000 })
    : setTimeout(fn, 50)

export const warmUpMainThread = (rounds = 12) => {
  let i = 0
  const step = () => {
    const shot = {
      speed: 1.9 + (i % 4) * 0.15,
      angle: -0.03 + i * 0.005,
      turn: i % 2 ? 'cw' : 'ccw',
    } as const
    simulateShot(POSITION, shot, 'red', { frameInterval: 0.1 })
    if (i % 3 === 0) shotStats({ ...shot, angle: 0 })
    if (++i < rounds) idle(step)
  }
  idle(step)
}
