/**
 * Sheet geometry, from the World Curling Rules of Curling (R1, "Sheet").
 * The rules give distances in feet; we convert to meters.
 *
 * Coordinate system (used everywhere in the engine):
 *   - Origin at the center of the button of the TARGET house.
 *   - +y points down the sheet, from the delivering end toward the target end,
 *     so the thrower is at negative y and the back line is at positive y.
 *   - +x points to the thrower's right when facing the target.
 *
 *     ─────────────────────────────  back line       y = +1.83
 *              ( ( (o) ) )            house, button at (0, 0)
 *     ─────────────────────────────  tee line        y =  0
 *     ─────────────────────────────  far hog line    y = -6.40
 *                   ...
 *     ─────────────────────────────  near hog line   y = -28.35  (shots start here)
 *     ─────────────────────────────  near tee line   y = -34.75
 *                   []                hack            y = -38.40
 */
import { ft } from './units.ts'
import { vec, type Vec2 } from './vec.ts'

/** Maximum playing width between side lines (WCF: 4.75 m). */
export const SHEET_WIDTH = 4.75
export const HALF_WIDTH = SHEET_WIDTH / 2

/** Tee line to tee line. */
export const TEE_TO_TEE = ft(114)
/** Tee line to hog line, at each end. */
export const TEE_TO_HOG = ft(21)
/** Tee line to back line. */
export const TEE_TO_BACK = ft(6)
/** Tee line to hack line. */
export const TEE_TO_HACK = ft(12)
/** Tee line to the end of the sheet: a 150 ft sheet with 114 ft tee-to-tee. */
export const TEE_TO_END = ft(18)

/** House ring outer radii. */
export const RING_RADII = {
  twelveFoot: ft(6),
  eightFoot: ft(4),
  fourFoot: ft(2),
  button: ft(0.5),
} as const
export const HOUSE_RADIUS = RING_RADII.twelveFoot

export const BUTTON: Vec2 = vec(0, 0)

/** y-coordinates of the lines in the engine coordinate system (see file header). */
export const LINES = {
  // Target end
  end: TEE_TO_END,
  backLine: TEE_TO_BACK,
  teeLine: 0,
  farHogLine: -TEE_TO_HOG,
  // Delivering end
  nearHogLine: -(TEE_TO_TEE - TEE_TO_HOG),
  nearTeeLine: -TEE_TO_TEE,
  hack: -(TEE_TO_TEE + TEE_TO_HACK),
  start: -(TEE_TO_TEE + TEE_TO_END),
} as const

/**
 * Where shots begin in the simulator. Shots are parameterized by their velocity
 * on the center line at the near hog line (the common "hog-line speed" convention).
 */
export const RELEASE_Y = LINES.nearHogLine
