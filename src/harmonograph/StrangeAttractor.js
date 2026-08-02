// StrangeAttractor: a Clifford attractor — a chaotic discrete iterated
// map, not a continuous curve or a wandering point. Every step re-derives
// (x, y) purely from the previous (x, y) via a fixed nonlinear formula;
// the "path" it traces is non-periodic and never quite repeats, a
// different character from Harmonograph's quasi-periodic curves or
// FlowTrail/ChladniField's continuous wandering.
//
// x' = sin(a*y) + c*cos(a*x)
// y' = sin(b*x) + d*cos(b*y)
//
// Mostly the same generator contract as the others: reset(), points
// (array), configureRoughness(0..1), kick(strength). step(level, dt)
// still returns a point and pushes it, but `dt` is only used for impulse
// decay timing here — the map itself has no notion of elapsed time, just
// "one more iteration." The one real contract addition is `pointCloud =
// true`, which RidmographCanvas.vue feature-detects to draw individual
// dots instead of connecting consecutive points with a line — connecting
// every iteration would read as a scribbly mess rather than the
// attractor's actual shape, since the classic "recognizable" look of
// these attractors comes specifically from plotting scattered points.

export class StrangeAttractor {
  constructor({ width, height, maxPoints = 200000, baseOverride = {} } = {}) {
    this.width = width
    this.height = height
    this.maxPoints = maxPoints
    this.pointCloud = true
    this.roughness = 0
    this.impulseTau = 0.15

    // A well-known "interesting" Clifford parameter set (rich swirling
    // shape) plus small per-voice deltas — without those deltas, every
    // voice would trace the identical attractor shape stacked on the
    // same spot (the exact mud problem fixed earlier for Harmonograph;
    // see voiceSignature in generators.js).
    this.base = {
      a: -1.4 + (baseOverride.a ?? 0),
      b: 1.6 + (baseOverride.b ?? 0),
      c: 1.0 + (baseOverride.c ?? 0),
      d: 0.7 + (baseOverride.d ?? 0),
    }

    this.reset()
  }

  reset() {
    this.t = 0
    this.points = []
    this.x = 0
    this.y = 0
    this.impulse = 0
  }

  configureRoughness(roughness) {
    this.roughness = roughness
  }

  kick(strength = 1) {
    this.impulse = Math.min(2, this.impulse + strength)
  }

  /**
   * TODO(you): how much `level` is allowed to move a/b/c/d. Kept
   * deliberately small (range ~0.12) — Clifford attractors are
   * chaotically sensitive to their parameters, so a big swing doesn't
   * just "intensify" the shape the way turning up amplitude does
   * elsewhere; it can snap the whole attractor into a boring fixed point
   * or a simple closed loop. If you want the shape to visibly morph
   * more with the music, widen this gradually and watch for it
   * collapsing rather than assuming more range is always better.
   */
  _params(level) {
    const range = 0.12
    return {
      a: this.base.a + level * range,
      b: this.base.b - level * range * 0.6,
      c: this.base.c + level * range * 0.4,
      d: this.base.d - level * range * 0.3,
    }
  }

  step(level = 0, dt = 0.02) {
    this.t += dt
    const { a, b, c, d } = this._params(level)

    // The "kick" and roughness jitters perturb the input position before
    // the next iteration rather than after — the map's own dynamics then
    // pull the point back toward the attractor manifold over the next
    // several iterations, reading as a brief "spray" rather than a
    // permanent displacement. Kept small relative to the attractor's own
    // roughly [-2, 2] extent so it recovers within a handful of steps
    // instead of wandering for a long stretch before re-converging.
    if (this.impulse > 0.001) {
      this.x += (Math.random() - 0.5) * this.impulse * 0.8
      this.y += (Math.random() - 0.5) * this.impulse * 0.8
    }
    if (this.roughness) {
      this.x += (Math.random() - 0.5) * this.roughness * 0.06
      this.y += (Math.random() - 0.5) * this.roughness * 0.06
    }

    const nx = Math.sin(a * this.y) + c * Math.cos(a * this.x)
    const ny = Math.sin(b * this.x) + d * Math.cos(b * this.y)
    this.x = nx
    this.y = ny

    this.impulse *= Math.exp(-dt / this.impulseTau)

    // TODO(you): Clifford output for these parameter ranges stays
    // roughly within [-2, 2] — this scale constant maps that to canvas
    // pixels. Tune by eye; too large and the attractor's edges get
    // clipped off-canvas, too small and it reads as a tiny dense speck.
    const scale = Math.min(this.width, this.height) * 0.22
    const point = { x: this.x * scale, y: this.y * scale, energy: level + this.impulse }
    this.points.push(point)
    if (this.points.length > this.maxPoints) this.points.shift()

    return point
  }
}
