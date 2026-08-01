// FlowTrail: a second, genuinely different mark-making system from the
// Harmonograph. Instead of a closed pendulum curve, a single point
// wanders continuously across the canvas, steering through a smooth
// pseudo-noise "flow field" and bouncing softly off the edges rather than
// wrapping or teleporting (so the trace never has a long jump-line in it).
// Driven by one audio voice's level, plus a kick() impulse for individual
// note/hit onsets.
//
// Same generator contract as Harmonograph: reset(), step(level, dt) ->
// point, a `points` array, configureRoughness(0..1), and kick(strength).

import { bounceWithinBounds } from './edgeBounce'

export class FlowTrail {
  constructor({ width, height, maxPoints = 200000 } = {}) {
    this.width = width
    this.height = height
    this.maxPoints = maxPoints
    this.roughness = 0
    this.impulseTau = 0.15
    this.reset()
  }

  reset() {
    this.t = 0
    this.points = []
    this.x = 0
    this.y = 0
    // A fixed starting heading (not randomized) so voices sharing a start
    // position move together at first, diverging only as their own band's
    // audio pulls them apart — rather than fanning out immediately.
    this.heading = -Math.PI / 2
    this.impulse = 0
  }

  // roughness: 0 (smooth) .. 1 (rough/sketchy). Adds heading jitter each
  // step, the same "hand wobble" idea as Harmonograph's amplitude jitter.
  configureRoughness(roughness) {
    this.roughness = roughness
  }

  // Registers a hit — a detected onset in this voice's band. Strength is
  // roughly 0..1; impulses stack (capped) so a fast run of hits builds up
  // rather than each one just resetting the last.
  kick(strength = 1) {
    this.impulse = Math.min(2, this.impulse + strength)
  }

  // Cheap, dependency-free pseudo-noise: smoothly varying, deterministic
  // for a given (x, y, t), roughly in -1..1. Swap for real Perlin/simplex
  // noise later if you want a less "sine-y" field.
  _noise(x, y, t) {
    return (
      (Math.sin(x * 0.006 + t) * Math.cos(y * 0.004 - t * 0.7) +
        Math.sin((x + y) * 0.003 + t * 1.3)) /
      2
    )
  }

  /**
   * TODO(you): this is the creative core of the style — how this voice's
   * band level steers the point through the flow field. `level` is the
   * 0..1 band level for the current instant. `this._noise(x, y, t)` gives
   * a smooth, ever-changing value in roughly -1..1 for any position/time
   * you feed it — call it more than once with different scales/offsets to
   * layer detail.
   *
   * Return { turn, speed }: `turn` is a steering rate in radians/second
   * added to the heading; `speed` is forward motion in pixels/second. Both
   * are rates, not per-call deltas — step() scales them by dt itself, so
   * the point's actual pace on screen stays the same no matter how many
   * sub-steps roughness asks for. Individual hits/onsets don't belong
   * here — those come through kick() and are applied separately in step().
   *
   * Ideas to start from (pick one, blend, or invent your own):
   *   - level -> wider, slower turns at low level; tighter, faster at high
   *   - a second, faster-varying noise layer added into turn for fine wobble
   */
  _direction(level, t) {
    // Default: gentle level-agnostic wander, so the app works out of the
    // box before you tune it. Replace with your own mapping.
    const turn = this._noise(this.x, this.y, t) * 3 // rad/sec
    const speed = 90 // px/sec
    return { turn, speed }
  }

  step(level = 0, dt = 0.02) {
    this.t += dt
    const { turn, speed: baseSpeed } = this._direction(level, this.t)

    // The impulse layers a sudden extra swerve + burst of speed on top of
    // the ambient direction, then decays — the "pluck" for a detected hit.
    // speed/turn are rates (px/sec, rad/sec), so both get scaled by dt —
    // that's what keeps the point's pace independent of sub-step count.
    const speed = baseSpeed + this.impulse * 220
    this.heading += turn * dt + (this.impulse ? (Math.random() - 0.5) * this.impulse * 1.2 : 0)
    if (this.roughness) {
      this.heading += (Math.random() - 0.5) * this.roughness * 0.6
    }
    this.impulse *= Math.exp(-dt / this.impulseTau)

    // Soft-bounce off the canvas edges by mirroring the heading, instead
    // of wrapping/teleporting (which would draw a long stray line).
    const bounced = bounceWithinBounds(
      this.x,
      this.y,
      this.heading,
      speed,
      dt,
      this.width,
      this.height,
    )
    this.x = bounced.x
    this.y = bounced.y
    this.heading = bounced.heading

    const point = { x: this.x, y: this.y, energy: level + this.impulse }
    this.points.push(point)
    if (this.points.length > this.maxPoints) this.points.shift()

    return point
  }
}
