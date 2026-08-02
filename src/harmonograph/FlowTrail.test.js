import { describe, it, expect, beforeEach } from 'vitest'
import { FlowTrail } from './FlowTrail'

describe('FlowTrail', () => {
  let f
  beforeEach(() => {
    f = new FlowTrail({ width: 800, height: 600 })
  })

  it('starts at the center with a fixed heading', () => {
    expect(f.x).toBe(0)
    expect(f.y).toBe(0)
    expect(f.heading).toBeCloseTo(-Math.PI / 2, 10)
  })

  it('reset() returns to the start state after moving', () => {
    for (let i = 0; i < 50; i++) f.step(0.5, 0.02)
    expect(f.points.length).toBeGreaterThan(0)

    f.reset()
    expect(f.points).toEqual([])
    expect(f.x).toBe(0)
    expect(f.y).toBe(0)
    expect(f.impulse).toBe(0)
  })

  it('kick() stacks but caps impulse at 2', () => {
    f.kick(1)
    f.kick(1)
    f.kick(1)
    f.kick(1)
    expect(f.impulse).toBe(2)
  })

  it('never wanders outside the canvas bounds, even over many steps with kicks', () => {
    for (let i = 0; i < 3000; i++) {
      if (i % 50 === 0) f.kick(1)
      f.step(0.6, 0.02)
    }
    for (const p of f.points) {
      expect(p.x).toBeGreaterThanOrEqual(-f.width / 2 - 1e-6)
      expect(p.x).toBeLessThanOrEqual(f.width / 2 + 1e-6)
      expect(p.y).toBeGreaterThanOrEqual(-f.height / 2 - 1e-6)
      expect(p.y).toBeLessThanOrEqual(f.height / 2 + 1e-6)
    }
  })

  it('trims points to maxPoints', () => {
    const small = new FlowTrail({ width: 800, height: 600, maxPoints: 5 })
    for (let i = 0; i < 20; i++) small.step(0.2, 0.02)
    expect(small.points.length).toBe(5)
  })

  it('reports energy as level + decaying impulse', () => {
    f.kick(1)
    const point = f.step(0.4, 0.02)
    expect(point.energy).toBeGreaterThan(0.4) // impulse hasn't fully decayed
  })
})
