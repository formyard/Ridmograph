import { describe, it, expect, beforeEach } from 'vitest'
import { ReactionDiffusion } from './ReactionDiffusion'

describe('ReactionDiffusion', () => {
  let rd
  beforeEach(() => {
    rd = new ReactionDiffusion({ gridWidth: 40, gridHeight: 30 })
  })

  it('reset() fills U with 1 and V with 0 everywhere', () => {
    for (const val of rd.u) expect(val).toBe(1)
    for (const val of rd.v) expect(val).toBe(0)
  })

  it('_idx wraps toroidally at every edge', () => {
    expect(rd._idx(-1, 0)).toBe(rd._idx(rd.gridWidth - 1, 0))
    expect(rd._idx(rd.gridWidth, 0)).toBe(rd._idx(0, 0))
    expect(rd._idx(0, -1)).toBe(rd._idx(0, rd.gridHeight - 1))
    expect(rd._idx(0, rd.gridHeight)).toBe(rd._idx(0, 0))
  })

  it('inject() raises V near the injection point and falls off with distance', () => {
    rd.inject(20, 15, 0.8, 4)
    const center = rd.v[rd._idx(20, 15)]
    const edge = rd.v[rd._idx(20 + 4, 15)] // right at the radius boundary
    const outside = rd.v[rd._idx(20 + 10, 15)] // well outside the radius
    expect(center).toBeGreaterThan(0)
    expect(center).toBeGreaterThanOrEqual(edge)
    expect(outside).toBe(0)
  })

  it('inject() clamps V at 1 rather than exceeding it', () => {
    rd.inject(20, 15, 5, 2) // amount far larger than the 0..1 range
    expect(rd.v[rd._idx(20, 15)]).toBeLessThanOrEqual(1)
  })

  it('step() keeps U and V within [0, 1] over many iterations with repeated injection', () => {
    // Plain JS bounds-tracking rather than expect() per cell per
    // iteration — 1200 cells x 300 iterations x 2 arrays of individual
    // assertions is slow enough to blow the default test timeout for no
    // real benefit over checking the min/max once at the end.
    let minVal = Infinity
    let maxVal = -Infinity
    for (let i = 0; i < 300; i++) {
      rd.inject(20, 15, 0.4, 3)
      rd.step(0.037, 0.06)
      for (const val of rd.u) {
        if (val < minVal) minVal = val
        if (val > maxVal) maxVal = val
      }
      for (const val of rd.v) {
        if (val < minVal) minVal = val
        if (val > maxVal) maxVal = val
      }
    }
    expect(minVal).toBeGreaterThanOrEqual(0)
    expect(maxVal).toBeLessThanOrEqual(1)
  })

  it('feed/kill drift gradually toward the target rather than snapping', () => {
    const startFeed = rd.feed
    rd.step(0.09, 0.06) // far from the default 0.037 starting feed
    expect(rd.feed).toBeGreaterThan(startFeed)
    expect(rd.feed).toBeLessThan(0.09) // hasn't jumped all the way there in one step
  })

  it('does not mutate the grid in a way that produces NaN under normal use', () => {
    for (let i = 0; i < 500; i++) {
      if (i % 10 === 0) rd.inject(10 + (i % 20), 10, 0.3, 3)
      rd.step(0.037, 0.06)
    }
    for (const val of rd.u) expect(Number.isFinite(val)).toBe(true)
    for (const val of rd.v) expect(Number.isFinite(val)).toBe(true)
  })
})
