import { describe, it, expect, beforeEach } from 'vitest'
import { ChladniField } from './ChladniField'

describe('ChladniField', () => {
  let c
  beforeEach(() => {
    c = new ChladniField({ width: 800, height: 600 })
  })

  it('starts at the center with a fixed heading', () => {
    expect(c.x).toBe(0)
    expect(c.y).toBe(0)
    expect(c.heading).toBeCloseTo(-Math.PI / 2, 10)
  })

  it('reset() returns to the start state', () => {
    for (let i = 0; i < 50; i++) c.step(0.5, 0.02)
    c.reset()
    expect(c.points).toEqual([])
    expect(c.x).toBe(0)
    expect(c.y).toBe(0)
    expect(c.impulse).toBe(0)
  })

  it('kick() stacks but caps impulse at 2', () => {
    c.kick(1)
    c.kick(1)
    c.kick(1)
    c.kick(1)
    expect(c.impulse).toBe(2)
  })

  // Regression test: the original field formula (sin(...u)*cos(...v)
  // pairing) was identically zero along the entire vertical centerline
  // x=0 for ANY m/n — every voice starts exactly there, trapping it on a
  // permanent degenerate node and producing "just straight up and down"
  // motion. The fixed cos/sin pairing should not have that property.
  it('does not have a degenerate all-zero nodal line through the starting point', () => {
    const { m, n } = c._modes(0.5)
    const samples = [-200, -100, -50, 50, 100, 200].map((y) => c._field(0, y, m, n))
    const allNearZero = samples.every((v) => Math.abs(v) < 1e-6)
    expect(allNearZero).toBe(false)
  })

  it('roams across a meaningful portion of the canvas rather than staying near center', () => {
    for (let i = 0; i < 3000; i++) {
      const level = 0.3 + 0.3 * Math.sin(i * 0.01)
      if (i % 100 === 0) c.kick(1)
      c.step(level, 0.02)
    }
    let maxDist = 0
    for (const p of c.points) {
      maxDist = Math.max(maxDist, Math.hypot(p.x, p.y))
    }
    // Should have traveled well beyond a tiny cluster near the origin.
    expect(maxDist).toBeGreaterThan(100)
  })

  it('never wanders outside the canvas bounds', () => {
    for (let i = 0; i < 2000; i++) c.step(0.6, 0.02)
    for (const p of c.points) {
      expect(p.x).toBeGreaterThanOrEqual(-c.width / 2 - 1e-6)
      expect(p.x).toBeLessThanOrEqual(c.width / 2 + 1e-6)
      expect(p.y).toBeGreaterThanOrEqual(-c.height / 2 - 1e-6)
      expect(p.y).toBeLessThanOrEqual(c.height / 2 + 1e-6)
    }
  })
})
