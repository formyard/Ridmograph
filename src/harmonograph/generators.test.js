import { describe, it, expect } from 'vitest'
import {
  GENERATORS,
  DEFAULT_STYLE,
  voiceSignature,
  attractorSignature,
  VOICE_PRESETS,
  POSITION_OFFSETS,
  LAYOUTS,
  DEFAULT_LAYOUT,
} from './generators'

describe('GENERATORS registry', () => {
  it('every entry has a label, a working create(), and an ink profile', () => {
    for (const [key, entry] of Object.entries(GENERATORS)) {
      expect(typeof entry.label).toBe('string')
      expect(entry.label.length).toBeGreaterThan(0)
      const instance = entry.create({ width: 800, height: 600 })
      expect(instance).toBeTruthy()
      expect(entry.ink).toBeTruthy()
      expect(typeof entry.ink.strokeMin).toBe('number')
      expect(typeof entry.ink.alphaBase).toBe('number')
    }
  })

  it('DEFAULT_STYLE points at a real registry entry', () => {
    expect(GENERATORS[DEFAULT_STYLE]).toBeTruthy()
  })
})

describe('voiceSignature', () => {
  it('produces a distinct signature per voice index (no two voices identical)', () => {
    const signatures = VOICE_PRESETS.map((preset, i) => voiceSignature(i, preset))
    const serialized = signatures.map((s) => JSON.stringify(s))
    expect(new Set(serialized).size).toBe(signatures.length)
  })

  it('phaseStep spreads evenly across the full voice list', () => {
    const s0 = voiceSignature(0, VOICE_PRESETS[0])
    const s1 = voiceSignature(1, VOICE_PRESETS[1])
    expect(s1.p1 - s0.p1).toBeCloseTo((2 * Math.PI) / VOICE_PRESETS.length, 10)
  })

  it('lower-band voices get a different freqDelta than higher-band voices', () => {
    const bass = voiceSignature(0, VOICE_PRESETS.find((p) => p.id === 'kick'))
    const air = voiceSignature(4, VOICE_PRESETS.find((p) => p.id === 'air'))
    expect(bass.f1).not.toBeCloseTo(air.f1, 5)
  })
})

describe('attractorSignature', () => {
  it('the middle voice (index 2) gets a zero delta', () => {
    const sig = attractorSignature(2)
    // toBeCloseTo rather than toBe: -delta*0.7 etc. produce -0 for a
    // zero delta, which fails strict toBe(0) despite being numerically
    // equal to 0.
    expect(sig.a).toBeCloseTo(0, 10)
    expect(sig.b).toBeCloseTo(0, 10)
    expect(sig.c).toBeCloseTo(0, 10)
    expect(sig.d).toBeCloseTo(0, 10)
  })

  it('produces a distinct, symmetric spread across all 5 voice indices', () => {
    const sigs = [0, 1, 2, 3, 4].map(attractorSignature)
    const serialized = sigs.map((s) => JSON.stringify(s))
    expect(new Set(serialized).size).toBe(5)
    // Symmetric around the middle: index 0 and index 4 deltas should be
    // equal magnitude, opposite sign.
    expect(sigs[0].a).toBeCloseTo(-sigs[4].a, 10)
  })

  // Documented hard ceiling from the empirical delta sweep in the
  // function's own comment — regression guard against someone widening
  // the 0.05 magnitude without re-verifying it stays non-degenerate
  // (see StrangeAttractor.test.js for the actual chaos-regime check).
  it('keeps the delta magnitude at the empirically-verified-safe 0.05', () => {
    const sig = attractorSignature(0) // (0-2)*0.05 = -0.1... wait, index 0 delta base
    // delta = (index - 2) * 0.05; for index 0 that's -0.1 base, scaled per key
    expect(Math.abs(sig.a)).toBeCloseTo(0.1, 10)
  })
})

describe('layouts and voice presets', () => {
  it('every VOICE_PRESETS entry has a lo < hi Hz range', () => {
    for (const preset of VOICE_PRESETS) {
      expect(preset.lo).toBeLessThan(preset.hi)
    }
  })

  it('every LAYOUTS entry resolves each voice to a real POSITION_OFFSETS key', () => {
    for (const layout of Object.values(LAYOUTS)) {
      for (const preset of VOICE_PRESETS) {
        const key = layout.positionFor(preset.id)
        expect(POSITION_OFFSETS[key]).toBeTruthy()
      }
    }
  })

  it('DEFAULT_LAYOUT points at a real registry entry', () => {
    expect(LAYOUTS[DEFAULT_LAYOUT]).toBeTruthy()
  })
})
