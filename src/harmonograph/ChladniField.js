// ChladniField: a third, differently-shaped mark-making system. Instead
// of tracing a synthesized curve (Harmonograph) or wandering a noise
// field (FlowTrail), a single point traces the nodal lines of a
// Chladni-plate-style standing-wave interference pattern — the same
// physics behind sand settling into figures on a vibrating plate. The
// point follows a nodal line's own tangent direction (see _direction),
// correcting back toward it if it drifts off, with kick() briefly
// knocking it off-line like tapping the plate.
//
// Same generator contract as Harmonograph/FlowTrail: reset(), step(level,
// dt) -> point, a `points` array, configureRoughness(0..1), kick(strength).

import { bounceWithinBounds } from './edgeBounce'

export class ChladniField {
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
    this.heading = -Math.PI / 2
    this.impulse = 0
  }

  configureRoughness(roughness) {
    this.roughness = roughness
  }

  kick(strength = 1) {
    this.impulse = Math.min(2, this.impulse + strength)
  }

  // Classic two-mode Chladni superposition for a rectangular plate: u, v
  // map x, y (which are centered on 0, like every other generator here)
  // onto the plate's 0..1 extent, m, n are (non-integer here, for
  // continuous audio-driven motion rather than snapping between discrete
  // modes) mode numbers. Zero-crossings of this field are the pattern's
  // nodal lines.
  //
  // Note the cos(...u)*sin(...v) pairing rather than sin(...u)*cos(...v):
  // with the latter, every term's leading factor is sin(mode*u), which is
  // exactly 0 at u=0.5 — the plate's own center, i.e. every voice's start
  // position — collapsing the entire vertical centerline into one
  // permanent, degenerate node and trapping the point on it. The
  // cos/sin pairing used here doesn't share that coincidence.
  _field(x, y, m, n) {
    const u = x / this.width + 0.5
    const v = y / this.height + 0.5
    return (
      Math.cos(m * Math.PI * u) * Math.sin(n * Math.PI * v) -
      Math.cos(n * Math.PI * u) * Math.sin(m * Math.PI * v)
    )
  }

  /**
   * TODO(you): this is the creative core — how this voice's band level
   * picks the plate's mode numbers. Higher m/n means a finer nodal grid
   * (more, closer-together lines to settle onto); lower means a simpler
   * pattern. The default below pushes m up and n down (or vice versa) as
   * level rises, so the two modes drift apart in complexity rather than
   * moving together — tune the base offsets/ranges to taste, or derive
   * m/n from something else entirely (e.g. this voice's own Hz band, the
   * way voiceSignature in generators.js does for Harmonograph).
   */
  _modes(level) {
    const m = 2 + level * 6
    const n = 3 + (1 - level) * 5
    return { m, n }
  }

  // Follows the nodal line itself rather than just being pulled toward
  // the nearest zero-crossing: the field's gradient (fx, fy) points
  // *across* a nodal line, so rotating it 90 degrees gives the tangent
  // direction *along* it. Tracing that tangent is what actually produces
  // Chladni's signature look — straight-ish runs that bend where the
  // line's geometry bends — rather than a generic "wander with some
  // pull toward a point," which reads the same as FlowTrail's noise
  // field no matter how that pull is shaped. A weaker perpendicular
  // correction (toward decreasing |field|) keeps it from drifting far
  // off the line it's tracing, without dominating the tangent motion.
  _direction(level) {
    const { m, n } = this._modes(level)
    const eps = 6
    const f0 = this._field(this.x, this.y, m, n)
    const fx =
      (this._field(this.x + eps, this.y, m, n) - this._field(this.x - eps, this.y, m, n)) /
      (2 * eps)
    const fy =
      (this._field(this.x, this.y + eps, m, n) - this._field(this.x, this.y - eps, m, n)) /
      (2 * eps)

    // Tangent has two opposite directions (a line has no inherent
    // "forward") — pick whichever is closer to the current heading so
    // motion keeps flowing forward along the line instead of flip-
    // flopping every step.
    const tangentAngle = Math.atan2(fx, -fy)
    const altAngle = tangentAngle + Math.PI
    const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
    const followAngle =
      Math.abs(angleDiff(tangentAngle, this.heading)) < Math.abs(angleDiff(altAngle, this.heading))
        ? tangentAngle
        : altAngle

    const sign = f0 >= 0 ? 1 : -1
    const correctionAngle = Math.atan2(-sign * fy, -sign * fx)

    const turn = angleDiff(followAngle, this.heading) * 2.5 + angleDiff(correctionAngle, this.heading) * 0.5
    const speed = 90 + level * 70
    return { turn, speed }
  }

  step(level = 0, dt = 0.02) {
    this.t += dt
    const { turn, speed: baseSpeed } = this._direction(level)

    // The impulse is the "tap on the plate": a sudden extra swerve + burst
    // of speed that knocks the point off its settled node, then decays —
    // same shape as FlowTrail's onset handling.
    const speed = baseSpeed + this.impulse * 200
    this.heading += turn * dt + (this.impulse ? (Math.random() - 0.5) * this.impulse * 1.2 : 0)
    if (this.roughness) {
      this.heading += (Math.random() - 0.5) * this.roughness * 0.6
    }
    this.impulse *= Math.exp(-dt / this.impulseTau)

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
