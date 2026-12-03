import { describe, expect, it } from 'vitest'
import { HOUSE_END_VIEW } from './drawSheet.ts'
import {
  bestOrientation,
  fitViewport,
  screenRect,
  toScreen,
  toScreenVector,
  toWorld,
} from './viewport.ts'

describe('viewport', () => {
  for (const orientation of ['vertical', 'horizontal'] as const) {
    it(`${orientation}: screen and world coordinates round-trip, and the view fits`, () => {
      const vp = fitViewport(HOUSE_END_VIEW, 1200, 700, 12, orientation)
      for (const p of [
        { x: 0, y: 0 },
        { x: -1.4, y: 1.2 },
        { x: 2.1, y: -6 },
      ]) {
        const s = toScreen(vp, p)
        const back = toWorld(vp, s.x, s.y)
        expect(back.x).toBeCloseTo(p.x, 9)
        expect(back.y).toBeCloseTo(p.y, 9)
      }
      const r = screenRect(vp, HOUSE_END_VIEW)
      expect(r.x).toBeGreaterThanOrEqual(11.9)
      expect(r.y).toBeGreaterThanOrEqual(11.9)
      expect(r.x + r.w).toBeLessThanOrEqual(1188.1)
      expect(r.y + r.h).toBeLessThanOrEqual(688.1)
    })
  }

  it('vertical: the target end is up and the thrower\u2019s right is right', () => {
    const vp = fitViewport(HOUSE_END_VIEW, 400, 900, 0, 'vertical')
    expect(toScreenVector(vp, { x: 0, y: 1 }).y).toBeLessThan(0)
    expect(toScreenVector(vp, { x: 1, y: 0 }).x).toBeGreaterThan(0)
  })

  it('horizontal: the target end is right and the thrower\u2019s right is down', () => {
    const vp = fitViewport(HOUSE_END_VIEW, 1600, 600, 0, 'horizontal')
    expect(toScreenVector(vp, { x: 0, y: 1 }).x).toBeGreaterThan(0)
    expect(toScreenVector(vp, { x: 1, y: 0 }).y).toBeGreaterThan(0)
  })

  it('picks horizontal for wide areas and vertical for tall ones', () => {
    expect(bestOrientation(HOUSE_END_VIEW, 2000, 800)).toBe('horizontal')
    expect(bestOrientation(HOUSE_END_VIEW, 400, 900)).toBe('vertical')
  })
})
