// Harmonograph: a two-pendulum-pair harmonograph where the pendulum
// frequencies and amplitudes are continuously modulated by live audio
// bands rather than fixed constants + decay. Bass drives one x-axis
// pendulum, mid drives the other x pendulum and one y pendulum, and
// treble drives the remaining y pendulum, so low end shapes the wide
// gestures and high end shapes the fine detail.
//
// x(t) = A1*sin(f1*t + p1) + A2*sin(f2*t + p2)
// y(t) = A3*sin(f3*t + p3) + A4*sin(f4*t + p4)

export class Harmonograph {
  constructor({ width, height, maxPoints = 40000 } = {}) {
    this.width = width
    this.height = height
    this.maxPoints = maxPoints

    this.t = 0
    this.points = []

    // Base pendulum frequencies, deliberately close-but-not-equal ratios
    // (classic harmonograph territory) so the resting pattern before any
    // audio energy still traces an interesting Lissajous-like curve.
    this.base = {
      f1: 2.0,
      f2: 3.01,
      f3: 2.99,
      f4: 4.02,
      p1: 0,
      p2: Math.PI / 7,
      p3: Math.PI / 3,
      p4: Math.PI / 5,
    }
  }

  reset() {
    this.t = 0
    this.points = []
  }

  step({ bass = 0, mid = 0, treble = 0, rms = 0 } = {}, dt = 0.02) {
    const range = 1.4
    const f1 = this.base.f1 + bass * range
    const f2 = this.base.f2 + mid * range * 0.6
    const f3 = this.base.f3 + mid * range * 0.6
    const f4 = this.base.f4 + treble * range

    const ampScale = 0.18 + rms * 0.55
    const A = Math.min(this.width, this.height) * ampScale

    const x =
      A * 0.5 * Math.sin(f1 * this.t + this.base.p1) +
      A * 0.5 * Math.sin(f2 * this.t + this.base.p2)
    const y =
      A * 0.5 * Math.sin(f3 * this.t + this.base.p3) +
      A * 0.5 * Math.sin(f4 * this.t + this.base.p4)

    // treble nudges the pen forward faster, like finer detail resolving quicker
    this.t += dt * (0.6 + treble * 1.4)

    const point = { x, y, energy: rms }
    this.points.push(point)
    if (this.points.length > this.maxPoints) this.points.shift()

    return point
  }
}
