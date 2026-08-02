import { describe, it, expect } from 'vitest'
import { bounceWithinBounds } from './edgeBounce'

describe('bounceWithinBounds', () => {
  it('moves normally when nowhere near an edge', () => {
    const r = bounceWithinBounds(0, 0, 0, 100, 0.02, 800, 600)
    expect(r.x).toBeCloseTo(2, 5) // cos(0)*100*0.02
    expect(r.y).toBeCloseTo(0, 5)
    expect(r.heading).toBe(0)
  })

  it('reflects heading and clamps position at the right edge', () => {
    // Starting right at the boundary, heading straight right (0 rad) —
    // the next step would overshoot past hw, so it should reflect.
    const width = 800
    const hw = width / 2
    const r = bounceWithinBounds(hw - 1, 0, 0, 1000, 0.02, width, 600)
    expect(r.heading).toBeCloseTo(Math.PI, 5)
    expect(r.x).toBeLessThanOrEqual(hw)
  })

  it('reflects heading at the bottom/top edge', () => {
    const height = 600
    const hh = height / 2
    const r = bounceWithinBounds(0, hh - 1, Math.PI / 2, 1000, 0.02, 800, height)
    expect(r.heading).toBeCloseTo(-Math.PI / 2, 5)
    expect(r.y).toBeLessThanOrEqual(hh)
  })

  it('never returns a position outside the canvas bounds regardless of speed', () => {
    const width = 400
    const height = 300
    let x = 0
    let y = 0
    let heading = 0.37
    for (let i = 0; i < 5000; i++) {
      const r = bounceWithinBounds(x, y, heading, 5000, 0.02, width, height)
      x = r.x
      y = r.y
      heading = r.heading
      expect(x).toBeGreaterThanOrEqual(-width / 2 - 1e-6)
      expect(x).toBeLessThanOrEqual(width / 2 + 1e-6)
      expect(y).toBeGreaterThanOrEqual(-height / 2 - 1e-6)
      expect(y).toBeLessThanOrEqual(height / 2 + 1e-6)
    }
  })
})
