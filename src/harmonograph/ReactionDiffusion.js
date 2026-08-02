// ReactionDiffusion: a Gray-Scott chemical simulation — two substances
// (U, V) diffuse across a grid and react, producing organic blob/spot/
// stripe/coral patterns depending on the feed/kill rates. Structurally
// unlike every other file in this directory: this is not a per-voice
// "point traces a path" generator. It's one shared grid that every voice
// injects into, so it does not implement the reset()/step(level, dt)
// contract from Harmonograph.js et al. — RidmographCanvas.vue special-
// cases this style entirely rather than feature-detecting a flag on it
// (see its `props.styleName === 'reactionDiffusion'` branch).
//
// Runs at a low internal resolution (not full canvas pixels) since
// Gray-Scott patterns are inherently low-frequency/blobby and look fine
// upscaled — this keeps a Gray-Scott step (2 grids x a 9-point Laplacian
// stencil) cheap enough to run many times per drawn frame on the main
// thread.

export class ReactionDiffusion {
  constructor({ gridWidth = 160, gridHeight = 100 } = {}) {
    this.gridWidth = gridWidth
    this.gridHeight = gridHeight
    this.reset()
  }

  reset() {
    const n = this.gridWidth * this.gridHeight
    this.u = new Float32Array(n).fill(1)
    this.v = new Float32Array(n).fill(0)
    this._uNext = new Float32Array(n)
    this._vNext = new Float32Array(n)
    // Gray-Scott's classic "coral" regime as a starting point — feed/kill
    // drift toward whatever target step() is given (see its own comment)
    // rather than snapping, so the pattern family shifts smoothly instead
    // of jump-cutting between shapes.
    this.feed = 0.037
    this.kill = 0.06
  }

  _idx(x, y) {
    // Toroidal wrap (opposite edges connect) rather than a hard boundary
    // — patterns flow off one edge and back in from the other instead of
    // bouncing off / pooling at a visible wall.
    const gx = (x + this.gridWidth) % this.gridWidth
    const gy = (y + this.gridHeight) % this.gridHeight
    return gy * this.gridWidth + gx
  }

  /**
   * Stamps V-chemical (the "ink") at a grid-space position as a small
   * falloff blob rather than a single cell, so an injection is visibly
   * seeded immediately instead of needing several sim-steps to spread out
   * from one point. `amount` roughly 0..1 (a voice's band level or a
   * bigger burst on its own onset — see RidmographCanvas.vue's call site
   * for how per-voice level/onset map to this).
   */
  inject(gx, gy, amount, radius = 3) {
    const gxi = Math.round(gx)
    const gyi = Math.round(gy)
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d > radius) continue
        const idx = this._idx(gxi + dx, gyi + dy)
        this.v[idx] = Math.min(1, this.v[idx] + amount * (1 - d / radius))
      }
    }
  }

  /**
   * One Gray-Scott update across the whole grid. feedTarget/killTarget
   * are what feed/kill drift toward this step — pass slightly different
   * values as the track's overall energy/tempo changes to shift the
   * pattern family (spots vs. stripes vs. coral) with the music, not
   * just the injection points. TODO(you): the drift rate (0.02) and the
   * feed/kill range worth mapping energy across are both tunable — Gray-
   * Scott is sensitive enough to feed/kill that, like StrangeAttractor's
   * a/b/c/d, big swings can walk the pattern into a boring all-one-
   * chemical dead state rather than a livelier variant.
   */
  step(feedTarget = this.feed, killTarget = this.kill) {
    this.feed += (feedTarget - this.feed) * 0.02
    this.kill += (killTarget - this.kill) * 0.02

    const w = this.gridWidth
    const h = this.gridHeight
    const { u, v, feed, kill } = this
    const uNext = this._uNext
    const vNext = this._vNext
    const Du = 1.0
    const Dv = 0.5

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const uC = u[i]
        const vC = v[i]

        const iN = this._idx(x, y - 1)
        const iS = this._idx(x, y + 1)
        const iE = this._idx(x + 1, y)
        const iW = this._idx(x - 1, y)
        const iNE = this._idx(x + 1, y - 1)
        const iNW = this._idx(x - 1, y - 1)
        const iSE = this._idx(x + 1, y + 1)
        const iSW = this._idx(x - 1, y + 1)

        const lapU =
          (u[iN] + u[iS] + u[iE] + u[iW]) * 0.2 + (u[iNE] + u[iNW] + u[iSE] + u[iSW]) * 0.05 - uC
        const lapV =
          (v[iN] + v[iS] + v[iE] + v[iW]) * 0.2 + (v[iNE] + v[iNW] + v[iSE] + v[iSW]) * 0.05 - vC

        const reaction = uC * vC * vC
        let nu = uC + Du * lapU - reaction + feed * (1 - uC)
        let nv = vC + Dv * lapV + reaction - (feed + kill) * vC
        uNext[i] = nu < 0 ? 0 : nu > 1 ? 1 : nu
        vNext[i] = nv < 0 ? 0 : nv > 1 ? 1 : nv
      }
    }

    // Swap rather than copy — this frame's output becomes next frame's
    // input, and the old input arrays get reused as next frame's scratch.
    this.u = uNext
    this.v = vNext
    this._uNext = u
    this._vNext = v
  }
}
