// RadialSpectrum: the first generator driven by the actual shape of the
// frequency spectrum rather than a single averaged level. It traces one
// polygon "ring" — one vertex per frequency bin within this voice's band —
// around a fixed center, with a slow rotation applied between completed
// rings so consecutive rings land at slightly different angles.
// Accumulated over many rings that reads as a rotating rose built from the
// track's real spectral content, not a static polygon redrawn on top of
// itself.
//
// Deliberately NOT the same step(level, dt) contract as
// Harmonograph/FlowTrail/ChladniField: `step(bins, dt)` takes the whole
// current spectrum slice (one magnitude per bin, 0..1) rather than a
// single band level, and only advances a few vertices per call rather
// than a full ring — RidmographCanvas.vue's draw loop still calls step()
// substeps-many times per frame (same pacing every other generator uses),
// it just re-fetches the same `bins` array each frame and lets this class
// track its own position within the ring across frames via `_i`. Drawing
// a full 24-vertex ring in one frame (~16ms) would sweep the whole circle
// almost instantly and read as an already-filled disc; spreading the ring
// across many frames is what makes the rose build up gradually. `ringSize`
// is how the draw loop recognizes this generator and knows how many bins
// to request from AudioAnalyzer.getVoiceBins().
export class RadialSpectrum {
  constructor({ width, height, maxPoints = 200000, ringSize = 48 } = {}) {
    this.width = width
    this.height = height
    this.maxPoints = maxPoints
    this.ringSize = ringSize
    this.roughness = 0
    this.impulseTau = 0.15
    this.reset()
  }

  reset() {
    this.points = []
    this._i = 0
    this.rotation = 0
    this.impulse = 0
  }

  configureRoughness(roughness) {
    this.roughness = roughness
  }

  kick(strength = 1) {
    this.impulse = Math.min(2, this.impulse + strength)
  }

  /**
   * TODO(you): baseRadius/radiusRange/rotationStep shape the rose's
   * character — bigger radiusRange makes quiet vs. loud bins swing
   * further apart visually; faster rotationStep spins the rose open
   * quicker (fewer overlapping rings before it's rotated all the way
   * around) vs. slower building up a denser, more overlapped bloom.
   */
  step(bins, dt = 0.02) {
    const binLevel = bins?.[this._i % this.ringSize] ?? 0

    const shortSide = Math.min(this.width, this.height)
    const baseRadius = shortSide * 0.15
    const radiusRange = shortSide * 0.35
    const rotationStep = (Math.PI / 180) * 2 // per completed ring

    const angle = (this._i % this.ringSize) * ((2 * Math.PI) / this.ringSize) + this.rotation
    const jitter = this.roughness ? (Math.random() - 0.5) * this.roughness * 0.15 : 0
    const radius = baseRadius + (binLevel + jitter) * radiusRange + this.impulse * radiusRange * 0.4
    const x = Math.cos(angle) * radius
    const y = Math.sin(angle) * radius

    this._i += 1
    if (this._i % this.ringSize === 0) {
      this.rotation += rotationStep
    }
    this.impulse *= Math.exp(-dt / this.impulseTau)

    const point = { x, y, energy: binLevel + this.impulse }
    this.points.push(point)
    if (this.points.length > this.maxPoints) this.points.shift()

    return point
  }
}
