// Harmonograph: a two-pendulum-pair harmonograph where the pendulum
// frequencies and amplitude are continuously modulated by one audio
// "voice" — a single band's level, e.g. just the kick drum or just the
// vocal range — rather than the whole mix at once. A separate kick()
// impulse layers a percussive burst on top for individual note/hit
// onsets, decaying back to the ambient level afterward.
//
// x(t) = A1*sin(f1*t + p1) + A2*sin(f2*t + p2)
// y(t) = A3*sin(f3*t + p3) + A4*sin(f4*t + p4)

export class Harmonograph {
  constructor({
    width,
    height,
    maxPoints = 200000,
    freqSmoothingTau = 0.15,
    // Per-voice deltas added onto the shared base below (see
    // generators.js's voiceSignature) — this is what lets five voices
    // trace five different curve families instead of the same one at
    // different sizes.
    baseOverride = {},
  } = {}) {
    this.width = width
    this.height = height
    this.maxPoints = maxPoints
    // How quickly f1..f4 ease toward their audio-driven targets, in seconds.
    // Smaller = snappier but more prone to jagged joins between frames;
    // larger = smoother curve but slower to react to the music.
    this.freqSmoothingTau = freqSmoothingTau

    this.t = 0
    this.points = []

    // Base pendulum frequencies, deliberately close-but-not-equal ratios
    // (classic harmonograph territory) so the resting pattern before any
    // audio energy still traces an interesting Lissajous-like curve.
    this.base = {
      f1: 2.0 + (baseOverride.f1 ?? 0),
      f2: 3.01 + (baseOverride.f2 ?? 0),
      f3: 2.99 + (baseOverride.f3 ?? 0),
      f4: 4.02 + (baseOverride.f4 ?? 0),
      p1: 0 + (baseOverride.p1 ?? 0),
      p2: Math.PI / 7 + (baseOverride.p2 ?? 0),
      p3: Math.PI / 3 + (baseOverride.p3 ?? 0),
      p4: Math.PI / 5 + (baseOverride.p4 ?? 0),
    }

    // Current (smoothed) frequencies — these ease toward audio-driven
    // targets each step rather than snapping straight to them, so
    // consecutive points stay on a continuously-bending curve instead of
    // jumping between differently-shaped curves frame to frame.
    this.freq = { f1: this.base.f1, f2: this.base.f2, f3: this.base.f3, f4: this.base.f4 }

    this.jitterAmount = 0

    // A hit (kick()) adds to this and it decays back to 0 over ~impulseTau
    // seconds — the "pluck" that makes a specific onset visible as a burst
    // rather than just nudging the ambient level.
    this.impulse = 0
    this.impulseTau = 0.12
  }

  reset() {
    this.t = 0
    this.points = []
    this.freq = { f1: this.base.f1, f2: this.base.f2, f3: this.base.f3, f4: this.base.f4 }
    this.impulse = 0
  }

  // roughness: 0 (smooth) .. 1 (rough/sketchy). Drives two things: how
  // slowly the frequencies ease toward their audio targets (slower = fewer
  // sharp bends), and a small amount of per-step amplitude jitter that
  // gives the line a hand-drawn wobble instead of a pristine vector curve.
  configureRoughness(roughness) {
    const SMOOTH_TAU = 0.45
    const ROUGH_TAU = 0.03
    this.freqSmoothingTau = SMOOTH_TAU + roughness * (ROUGH_TAU - SMOOTH_TAU)
    this.jitterAmount = roughness * 0.03
  }

  // Registers a hit — a detected onset in this voice's band. Strength is
  // roughly 0..1; impulses stack (capped) so a fast run of hits builds up
  // rather than each one just resetting the last.
  kick(strength = 1) {
    this.impulse = Math.min(2, this.impulse + strength)
  }

  step(level = 0, dt = 0.02) {
    const range = 1.4
    const targetF1 = this.base.f1 + level * range
    const targetF2 = this.base.f2 + level * range * 0.6
    const targetF3 = this.base.f3 + level * range * 0.6
    const targetF4 = this.base.f4 + level * range

    // Exponential ease toward the target — frame-rate independent, so
    // sub-stepping (smaller dt, more calls per drawn frame) doesn't change
    // how quickly the frequency "catches up" to the music in real time.
    const alpha = 1 - Math.exp(-dt / this.freqSmoothingTau)
    this.freq.f1 += (targetF1 - this.freq.f1) * alpha
    this.freq.f2 += (targetF2 - this.freq.f2) * alpha
    this.freq.f3 += (targetF3 - this.freq.f3) * alpha
    this.freq.f4 += (targetF4 - this.freq.f4) * alpha

    // Capped so even a maxed-out impulse (2, see kick()) stacked on a
    // full level=1 keeps the curve mostly on-canvas: 0.18 + 0.45 + 0.3 =
    // 0.93 at the extreme, vs. the old 0.18 + 0.55 + 1.2 = 1.93 — nearly
    // double the canvas's shorter dimension, which sent the curve flying
    // off-screen on strong hits and produced long, wild straight-line
    // excursions instead of a contained "flare."
    const ampScale = 0.18 + level * 0.45 + this.impulse * 0.15
    const A = Math.min(this.width, this.height) * ampScale
    const jitterX = this.jitterAmount ? 1 + (Math.random() - 0.5) * 2 * this.jitterAmount : 1
    const jitterY = this.jitterAmount ? 1 + (Math.random() - 0.5) * 2 * this.jitterAmount : 1

    const x =
      A * jitterX * 0.5 * Math.sin(this.freq.f1 * this.t + this.base.p1) +
      A * jitterX * 0.5 * Math.sin(this.freq.f2 * this.t + this.base.p2)
    const y =
      A * jitterY * 0.5 * Math.sin(this.freq.f3 * this.t + this.base.p3) +
      A * jitterY * 0.5 * Math.sin(this.freq.f4 * this.t + this.base.p4)

    // level nudges the pen forward faster, like finer detail resolving quicker
    this.t += dt * (0.6 + level * 1.4)
    this.impulse *= Math.exp(-dt / this.impulseTau)

    const point = { x, y, energy: level + this.impulse }
    this.points.push(point)
    if (this.points.length > this.maxPoints) this.points.shift()

    return point
  }
}
