import { describe, it, expect, vi } from 'vitest'
import { AudioAnalyzer } from './AudioAnalyzer'

// connectMic()/connectFile()/play()/pause()/disconnect()/getTime() are
// thin glue over real browser APIs (AudioContext, <audio> elements,
// getUserMedia) not available in Vitest's node environment — the e2e
// suite exercises those in a real browser instead. These tests cover the
// pure band/spectral math by wiring up a fake analyser directly, the way
// _ensureContext() normally would from a real AudioContext.

const FFT_BINS = 1024 // matches fftSize=2048 -> frequencyBinCount=1024
const TIME_SAMPLES = 2048

function makeAnalyzer({ sampleRate = 44100, freqFill = () => 0, timeFill = () => 128 } = {}) {
  const a = new AudioAnalyzer()
  a.audioCtx = { sampleRate }
  a.freqData = new Uint8Array(FFT_BINS)
  a.timeData = new Uint8Array(TIME_SAMPLES)
  a.analyser = {
    getByteFrequencyData(arr) {
      for (let i = 0; i < arr.length; i++) arr[i] = freqFill(i)
    },
    getByteTimeDomainData(arr) {
      for (let i = 0; i < arr.length; i++) arr[i] = timeFill(i)
    },
  }
  return a
}

describe('AudioAnalyzer band math', () => {
  it('getBands() returns 0s when no analyser is connected', () => {
    const a = new AudioAnalyzer()
    expect(a.getBands()).toEqual({ bass: 0, mid: 0, treble: 0, rms: 0 })
  })

  it('getBands() reports full-scale bass when only low bins are hot', () => {
    // nyquist = 22050, binHz ≈ 21.5 — bin index for 100Hz is ~4-5.
    const a = makeAnalyzer({ freqFill: (i) => (i < 10 ? 255 : 0) })
    const bands = a.getBands()
    expect(bands.bass).toBeGreaterThan(0.5)
    expect(bands.treble).toBeCloseTo(0, 5)
  })

  it('getBands() reports rms 0 for silence and >0 for a full-scale square wave', () => {
    const silent = makeAnalyzer({ timeFill: () => 128 })
    expect(silent.getBands().rms).toBeCloseTo(0, 10)

    const loud = makeAnalyzer({ timeFill: (i) => (i % 2 === 0 ? 0 : 255) })
    expect(loud.getBands().rms).toBeGreaterThan(0.9)
  })

  it('getVoiceBins() splits a band into the requested number of sub-bands', () => {
    const a = makeAnalyzer({ freqFill: (i) => (i < 20 ? 255 : 0) })
    // getVoiceBins() reads whatever is already in this.freqData rather
    // than refreshing it itself (see its own comment) — a caller
    // normally triggers that refresh via getBands()/getSpectralFeatures()
    // earlier in the same frame.
    a.getSpectralFeatures()
    const bins = a.getVoiceBins(20, 500, 4)
    expect(bins).toHaveLength(4)
    // Energy concentrated in the low end of the range -> earlier bins hotter.
    expect(bins[0]).toBeGreaterThan(bins[bins.length - 1])
  })

  it('getVoiceBins() returns zeros when no analyser is connected', () => {
    const a = new AudioAnalyzer()
    expect(a.getVoiceBins(20, 500, 3)).toEqual([0, 0, 0])
  })

  it('getSpectralFeatures() centroid leans toward 0 for bass-heavy content, 1 for treble-heavy', () => {
    const bassHeavy = makeAnalyzer({ freqFill: (i) => (i < 5 ? 255 : 0) })
    const trebleHeavy = makeAnalyzer({ freqFill: (i) => (i > FFT_BINS - 5 ? 255 : 0) })
    expect(bassHeavy.getSpectralFeatures().centroid).toBeLessThan(
      trebleHeavy.getSpectralFeatures().centroid,
    )
  })

  it('getSpectralFeatures() zcr is 0 for a flat signal and high for a fast-alternating one', () => {
    const flat = makeAnalyzer({ timeFill: () => 128 })
    expect(flat.getSpectralFeatures().zcr).toBe(0)

    const alternating = makeAnalyzer({ timeFill: (i) => (i % 2 === 0 ? 0 : 255) })
    expect(alternating.getSpectralFeatures().zcr).toBeGreaterThan(0.9)
  })

  it('getSpectralFeatures() returns zeros when no analyser is connected', () => {
    const a = new AudioAnalyzer()
    expect(a.getSpectralFeatures()).toEqual({ centroid: 0, zcr: 0 })
  })
})

describe('AudioAnalyzer.getVoiceReadings onset detection', () => {
  const presets = [{ id: 'kick', lo: 40, hi: 100 }]

  it('returns zeroed readings with no analyser connected', () => {
    const a = new AudioAnalyzer()
    expect(a.getVoiceReadings(presets)).toEqual({
      kick: { level: 0, onset: false, onsetStrength: 0 },
    })
  })

  it('does not fire an onset on the very first reading (baseline seeds to current level)', () => {
    const a = makeAnalyzer({ freqFill: (i) => (i < 10 ? 200 : 0) })
    const readings = a.getVoiceReadings(presets)
    expect(readings.kick.onset).toBe(false)
  })

  it('fires an onset when level spikes well above a quiet trailing baseline', () => {
    const a = makeAnalyzer({ freqFill: () => 0 })
    // Establish a quiet baseline over several calls.
    for (let i = 0; i < 5; i++) a.getVoiceReadings(presets)

    // Now spike the kick band loud.
    a.analyser.getByteFrequencyData = (arr) => {
      for (let i = 0; i < arr.length; i++) arr[i] = i < 10 ? 255 : 0
    }
    const readings = a.getVoiceReadings(presets)
    expect(readings.kick.onset).toBe(true)
    expect(readings.kick.onsetStrength).toBeGreaterThan(0)
  })

  it('does not re-trigger an onset immediately after one just fired (retrigger cooldown)', () => {
    const a = makeAnalyzer({ freqFill: () => 0 })
    for (let i = 0; i < 5; i++) a.getVoiceReadings(presets)
    a.analyser.getByteFrequencyData = (arr) => {
      for (let i = 0; i < arr.length; i++) arr[i] = i < 10 ? 255 : 0
    }
    const first = a.getVoiceReadings(presets)
    const second = a.getVoiceReadings(presets) // called synchronously, well within RETRIGGER_MS
    expect(first.kick.onset).toBe(true)
    expect(second.kick.onset).toBe(false)
  })

  it('never onsets on silence, regardless of baseline', () => {
    const a = makeAnalyzer({ freqFill: () => 0 })
    for (let i = 0; i < 10; i++) {
      expect(a.getVoiceReadings(presets).kick.onset).toBe(false)
    }
  })
})

describe('AudioAnalyzer.getTempoPace', () => {
  it('is 0 with no onsets having occurred', () => {
    const a = new AudioAnalyzer()
    expect(a.getTempoPace()).toBe(0)
  })

  it('rises above 0 after several onsets fire in quick succession', () => {
    // getVoiceReadings()/getTempoPace() both read real wall-clock time
    // (performance.now()) to space out onsets and window the tempo
    // calculation — calling them back-to-back synchronously advances
    // real time by ~0ms, which the retrigger/tempo cooldowns correctly
    // treat as "still the same instant" and suppress. Simulating actual
    // elapsed time via a controllable clock is what makes this
    // testable at all.
    let clock = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock)

    const a = makeAnalyzer({ freqFill: () => 0 })
    const presets = [
      { id: 'kick', lo: 40, hi: 100 },
      { id: 'bass', lo: 100, hi: 250 },
    ]
    a.getVoiceReadings(presets) // seed baselines

    // Alternate which band spikes, advancing the clock 200ms between
    // onsets — comfortably past both the 90ms per-band retrigger
    // cooldown and the 60ms shared tempo cooldown.
    for (let i = 0; i < 6; i++) {
      clock += 200
      const hot = i % 2 === 0 ? 'kick' : 'bass'
      a.analyser.getByteFrequencyData = (arr) => {
        for (let j = 0; j < arr.length; j++) {
          const inKickRange = j < 10
          const inBassRange = j >= 10 && j < 20
          arr[j] = (hot === 'kick' && inKickRange) || (hot === 'bass' && inBassRange) ? 255 : 0
        }
      }
      a.getVoiceReadings(presets)
    }
    expect(a.getTempoPace()).toBeGreaterThan(0)

    vi.restoreAllMocks()
  })
})
