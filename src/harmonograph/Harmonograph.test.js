import { describe, it, expect, beforeEach } from 'vitest'
import { Harmonograph } from './Harmonograph'

describe('Harmonograph', () => {
  let h
  beforeEach(() => {
    h = new Harmonograph({ width: 800, height: 600 })
  })

  it('applies baseOverride deltas onto the shared base frequencies/phases', () => {
    const withOverride = new Harmonograph({
      width: 800,
      height: 600,
      baseOverride: { f1: 0.5, p3: 0.2 },
    })
    expect(withOverride.base.f1).toBeCloseTo(2.0 + 0.5, 10)
    expect(withOverride.base.p3).toBeCloseTo(Math.PI / 3 + 0.2, 10)
    // Untouched keys fall back to the default base, not zero.
    expect(withOverride.base.f2).toBeCloseTo(3.01, 10)
  })

  it('reset() clears points, elapsed time, and impulse', () => {
    h.kick(1)
    for (let i = 0; i < 10; i++) h.step(0.5, 0.02)
    expect(h.points.length).toBeGreaterThan(0)

    h.reset()
    expect(h.points).toEqual([])
    expect(h.t).toBe(0)
    expect(h.impulse).toBe(0)
  })

  it('kick() stacks but caps impulse at 2', () => {
    h.kick(1)
    h.kick(1)
    h.kick(1)
    h.kick(1)
    expect(h.impulse).toBe(2)
  })

  it('step() pushes a point and reports energy as level + impulse (post-decay)', () => {
    h.kick(0.5)
    const point = h.step(0.3, 0.02)
    expect(h.points.at(-1)).toBe(point)
    // impulse decays *before* energy is computed within step(), so the
    // reported energy reflects the post-decay impulse, not the raw 0.5
    // just kicked in.
    const expectedImpulse = 0.5 * Math.exp(-0.02 / h.impulseTau)
    expect(point.energy).toBeCloseTo(0.3 + expectedImpulse, 10)
  })

  it('trims points to maxPoints', () => {
    const small = new Harmonograph({ width: 800, height: 600, maxPoints: 5 })
    for (let i = 0; i < 20; i++) small.step(0.2, 0.02)
    expect(small.points.length).toBe(5)
  })

  // Regression test: amplitude used to be able to reach ~1.93x the
  // canvas's shorter dimension on a maxed-out impulse + full level,
  // sending the curve wildly off-canvas (see the "shooting zigzag"
  // fix). The cap should now keep it well under the canvas extent.
  it('keeps amplitude bounded even at max level and max stacked impulse', () => {
    const short = Math.min(h.width, h.height)
    h.kick(1)
    h.kick(1) // impulse capped at 2
    let maxAbsX = 0
    let maxAbsY = 0
    for (let i = 0; i < 200; i++) {
      const p = h.step(1, 0.02) // level pinned at max
      maxAbsX = Math.max(maxAbsX, Math.abs(p.x))
      maxAbsY = Math.max(maxAbsY, Math.abs(p.y))
    }
    // ampScale maxes out at 0.18 + 0.45 + 0.3 = 0.93, and x/y are each
    // at most A*1.0 (both sine terms aligned) — well short of the old
    // 1.93x blowup.
    expect(maxAbsX).toBeLessThan(short * 1.0)
    expect(maxAbsY).toBeLessThan(short * 1.0)
  })

  it('frequencies ease toward audio-driven targets rather than snapping', () => {
    const f1Before = h.freq.f1
    h.step(1, 0.02)
    const f1After = h.freq.f1
    // Target is base.f1 + level*range = 2.0 + 1*1.4 = 3.4, moving up from 2.0
    expect(f1After).toBeGreaterThan(f1Before)
    expect(f1After).toBeLessThan(3.4)
  })
})
