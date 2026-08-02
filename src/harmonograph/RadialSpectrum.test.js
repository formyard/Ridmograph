import { describe, it, expect, beforeEach } from 'vitest'
import { RadialSpectrum } from './RadialSpectrum'

describe('RadialSpectrum', () => {
  let r
  beforeEach(() => {
    r = new RadialSpectrum({ width: 800, height: 600, ringSize: 8 })
  })

  it('exposes ringSize (how RidmographCanvas.vue feature-detects ring mode)', () => {
    expect(typeof r.ringSize).toBe('number')
  })

  it('advances one bin index per step() call, wrapping at ringSize', () => {
    const bins = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]
    for (let i = 0; i < 8; i++) r.step(bins, 0.02)
    expect(r._i).toBe(8)
    // 9th call wraps back to bin 0
    const p = r.step(bins, 0.02)
    expect(p.energy).toBeCloseTo(bins[0], 5)
  })

  it('bumps rotation only after a full ring completes', () => {
    const bins = new Array(8).fill(0.5)
    expect(r.rotation).toBe(0)
    for (let i = 0; i < 7; i++) r.step(bins, 0.02)
    expect(r.rotation).toBe(0) // ring not yet complete
    r.step(bins, 0.02) // 8th step completes the ring
    expect(r.rotation).toBeGreaterThan(0)
  })

  it('treats a missing bin value as 0 rather than throwing', () => {
    expect(() => r.step(undefined, 0.02)).not.toThrow()
    const p = r.step(undefined, 0.02)
    expect(p.energy).toBeCloseTo(0, 5)
  })

  it('reset() clears points, ring index, and rotation', () => {
    const bins = new Array(8).fill(0.5)
    for (let i = 0; i < 20; i++) r.step(bins, 0.02)
    r.reset()
    expect(r.points).toEqual([])
    expect(r._i).toBe(0)
    expect(r.rotation).toBe(0)
  })

  it('places vertices at increasing radius for louder bins', () => {
    const quiet = new RadialSpectrum({ width: 800, height: 600, ringSize: 4 })
    const loud = new RadialSpectrum({ width: 800, height: 600, ringSize: 4 })
    const quietPoint = quiet.step([0.0, 0, 0, 0], 0.02)
    const loudPoint = loud.step([1.0, 0, 0, 0], 0.02)
    const quietRadius = Math.hypot(quietPoint.x, quietPoint.y)
    const loudRadius = Math.hypot(loudPoint.x, loudPoint.y)
    expect(loudRadius).toBeGreaterThan(quietRadius)
  })
})
