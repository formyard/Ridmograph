import { describe, it, expect, beforeEach } from 'vitest'
import { StrangeAttractor } from './StrangeAttractor'
import { attractorSignature } from './generators'

describe('StrangeAttractor', () => {
  let a
  beforeEach(() => {
    a = new StrangeAttractor({ width: 800, height: 600 })
  })

  it('flags itself as a point-cloud generator', () => {
    expect(a.pointCloud).toBe(true)
  })

  it('applies baseOverride deltas onto the base Clifford parameters', () => {
    const withOverride = new StrangeAttractor({
      width: 800,
      height: 600,
      baseOverride: { a: 0.1, c: -0.05 },
    })
    expect(withOverride.base.a).toBeCloseTo(-1.4 + 0.1, 10)
    expect(withOverride.base.c).toBeCloseTo(1.0 - 0.05, 10)
    expect(withOverride.base.b).toBeCloseTo(1.6, 10) // untouched
  })

  it('reset() clears points and impulse', () => {
    for (let i = 0; i < 50; i++) a.step(0.5, 0.02)
    a.reset()
    expect(a.points).toEqual([])
    expect(a.x).toBe(0)
    expect(a.y).toBe(0)
    expect(a.impulse).toBe(0)
  })

  it('kick() stacks but caps impulse at 2', () => {
    a.kick(1)
    a.kick(1)
    a.kick(1)
    a.kick(1)
    expect(a.impulse).toBe(2)
  })

  it('stays bounded (does not diverge to infinity) over many iterations', () => {
    for (let i = 0; i < 5000; i++) {
      const level = 0.5 + 0.5 * Math.sin(i * 0.01)
      a.step(level, 0.02)
    }
    for (const p of a.points.slice(-1000)) {
      expect(Number.isFinite(p.x)).toBe(true)
      expect(Number.isFinite(p.y)).toBe(true)
      // Clifford output for these parameter ranges stays within roughly
      // [-2, 2] before the canvas scale is applied (scale = shortSide *
      // 0.22), so points should stay well within the canvas extent.
      expect(Math.abs(p.x)).toBeLessThan(Math.min(a.width, a.height))
      expect(Math.abs(p.y)).toBeLessThan(Math.min(a.width, a.height))
    }
  })

  // Regression test for the exact failure mode found during tuning: a
  // per-voice parameter delta of 0.09 in this direction collapsed one
  // voice into a degenerate ~4-point periodic loop instead of a rich
  // chaotic trace. attractorSignature's delta magnitude (0.05) must stay
  // safely inside the non-degenerate regime for all 5 voice indices.
  it('attractorSignature deltas keep every voice index in a rich, non-degenerate regime', () => {
    for (let index = 0; index < 5; index++) {
      const gen = new StrangeAttractor({
        width: 800,
        height: 600,
        baseOverride: attractorSignature(index),
      })
      const uniqueCells = new Set()
      for (let i = 0; i < 5000; i++) {
        const p = gen.step(0.5, 0.02)
        if (i > 100) uniqueCells.add(`${Math.round(p.x)},${Math.round(p.y)}`)
      }
      // A degenerate collapse (small periodic cycle) produces only a
      // handful of distinct visited cells; a healthy chaotic trace
      // visits hundreds+ within 5000 iterations.
      expect(uniqueCells.size).toBeGreaterThan(200)
    }
  })

  it('kick() perturbs position without permanently breaking the attractor (recovers to bounded output)', () => {
    for (let i = 0; i < 200; i++) a.step(0.5, 0.02)
    a.kick(2)
    for (let i = 0; i < 500; i++) {
      const p = a.step(0.5, 0.02)
      expect(Number.isFinite(p.x)).toBe(true)
      expect(Number.isFinite(p.y)).toBe(true)
    }
  })
})
