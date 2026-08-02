import { Harmonograph } from './Harmonograph'
import { FlowTrail } from './FlowTrail'
import { ChladniField } from './ChladniField'
import { RadialSpectrum } from './RadialSpectrum'
import { StrangeAttractor } from './StrangeAttractor'
import { ReactionDiffusion } from './ReactionDiffusion'

// How dark/thick each style's strokes are, read by RidmographCanvas.vue
// instead of one hardcoded formula for every generator. A wandering-point
// generator (Harmonograph/FlowTrail/ChladniField) keeps covering new
// canvas area over a track's runtime, so it can afford heavier ink.
// RadialSpectrum instead redraws the same handful of angular slices over
// and over (each ring revisits the same wedge of the circle, just rotated
// a couple degrees), so overlap accumulates far faster there — the same
// ink weight that looks fine on a curve saturates a radial plot to solid
// black well before a typical song ends. Kept as flat numbers rather than
// a multiplier on the default formula since "as thin/light as possible
// while still visible" is the actual goal, not a fraction of something
// tuned for a different kind of mark.
const DEFAULT_INK = { strokeMin: 0.25, strokeRange: 4.5, alphaBase: 18, alphaRange: 90 }
const RADIAL_INK = { strokeMin: 0.15, strokeRange: 1.2, alphaBase: 12, alphaRange: 55 }

// Registry of pluggable mark-making systems. Each entry's `create` returns
// an object implementing the shared generator contract: reset(), points
// (array), step(level, dt) -> point, configureRoughness(0..1), kick(strength).
// RadialSpectrum additionally exposes `ringSize` — RidmographCanvas.vue
// feature-detects that to switch from time-based substepping to
// ring-based (see its draw loop for details).
export const GENERATORS = {
  harmonograph: { label: 'Harmonograph', create: (opts) => new Harmonograph(opts), ink: DEFAULT_INK },
  flowtrail: { label: 'Flow Trail', create: (opts) => new FlowTrail(opts), ink: DEFAULT_INK },
  chladni: { label: 'Chladni Field', create: (opts) => new ChladniField(opts), ink: DEFAULT_INK },
  radialSpectrum: {
    label: 'Radial Spectrum',
    create: (opts) => new RadialSpectrum(opts),
    ink: RADIAL_INK,
  },
  attractor: { label: 'Strange Attractor', create: (opts) => new StrangeAttractor(opts), ink: DEFAULT_INK },
  // Not a per-voice generator — RidmographCanvas.vue special-cases this
  // style entirely (its own draw path, no per-voice line/point drawing;
  // see its `styleName === 'reactionDiffusion'` branch) rather than
  // calling `create` the way every other style does. Kept here only so
  // the style dropdown and registry stay a single source of truth for
  // labels/keys.
  reactionDiffusion: {
    label: 'Reaction-Diffusion',
    create: (opts) => new ReactionDiffusion(opts),
    ink: DEFAULT_INK,
  },
}

export const DEFAULT_STYLE = 'harmonograph'

/**
 * Gives each voice its own harmonograph "signature" — small deltas
 * layered onto Harmonograph's shared base frequencies/phases (f1..f4,
 * p1..p4; see Harmonograph.js's `this.base`). Without this, every voice
 * traces close to the same curve family and just scales up or down with
 * its band's level — so with the default center layout, five overlapping
 * near-identical curves pile into one dense mass instead of reading as
 * five distinct, interleaving shapes.
 *
 * Two deltas, both starting points to retune by ear rather than fixed
 * rules:
 *   - freqDelta is driven by the voice's own Hz band (log-mapped across
 *     the full kick..air range), so lower voices trace tighter loops and
 *     higher ones wider, more elaborate curves — echoing the band's
 *     actual pitch register rather than an arbitrary per-voice constant.
 *   - phaseStep spreads voices evenly by index so, even before audio
 *     drives them apart, five voices sharing a start point fan out into
 *     different curve angles instead of drawing directly on top of each
 *     other. Kept as a separate lever from freqDelta since phase controls
 *     starting angle while frequency controls loop tightness — tune them
 *     independently if one voice still reads as "hidden" behind another.
 */
export function voiceSignature(index, preset) {
  const bandCenterHz = Math.sqrt(preset.lo * preset.hi)
  const logPos =
    (Math.log(bandCenterHz) - Math.log(40)) / (Math.log(14000) - Math.log(40))
  const freqDelta = (logPos - 0.5) * 0.6 // roughly -0.3..+0.3 across the voice range

  const phaseStep = (index * 2 * Math.PI) / VOICE_PRESETS.length

  return {
    f1: freqDelta,
    f4: -freqDelta * 0.5,
    p1: phaseStep,
    p3: phaseStep * 0.6,
  }
}

/**
 * Same idea as voiceSignature but for StrangeAttractor's a/b/c/d — small
 * per-voice deltas so 5 voices don't all trace the identical attractor
 * shape stacked on the same spot. Deliberately index-driven (not derived
 * from the voice's Hz band the way voiceSignature is) rather than a
 * fancier mapping: Clifford attractors are chaotically sensitive to their
 * parameters in a genuinely unpredictable, non-monotonic way — empirical
 * testing found a delta of 0.09 in this exact same direction collapsed
 * one voice into a degenerate 4-point loop while 0.06 stayed rich, then
 * partially recovered at 0.075 before collapsing again at 0.08. A
 * "smarter" per-band mapping would just be more surface area for that
 * same unpredictability to bite on. 0.05 here is empirically verified
 * safe for all 5 voices (see the delta sweep this was tuned against) —
 * treat that as a hard ceiling to test against, not a starting point to
 * casually widen.
 */
export function attractorSignature(index) {
  const delta = (index - 2) * 0.05
  return {
    a: delta,
    b: -delta * 0.7,
    c: delta * 0.5,
    d: -delta * 0.4,
  }
}

// Five voices: a fixed frequency-band slice standing in for "an
// instrument" (true source separation isn't realistic in real time in the
// browser) and a default color. Each is independently toggleable, and
// reacts to its own band's onsets via kick(). Start position is decided
// separately, by the selected layout (see LAYOUTS below) — not fixed per
// voice — so the same five voices can start scattered, all together in
// the center, or all together in one corner.
export const VOICE_PRESETS = [
  { id: 'kick', label: 'Kick', lo: 40, hi: 100, color: '#8e1f2c' },
  { id: 'bass', label: 'Bass', lo: 100, hi: 250, color: '#2c5a8e' },
  { id: 'lowmid', label: 'Vocal/Low-mid', lo: 250, hi: 2000, color: '#3a7d44' },
  { id: 'presence', label: 'Presence', lo: 2000, hi: 6000, color: '#8a5a2c' },
  { id: 'air', label: 'Air/Cymbals', lo: 6000, hi: 14000, color: '#5a3a8a' },
]

// Fraction of half-width/half-height used to offset each slot from canvas
// center — corners kept away from the very edge so a voice's initial
// trajectory has room to breathe before it reaches a boundary.
export const POSITION_OFFSETS = {
  center: { ox: 0, oy: 0 },
  tl: { ox: -0.4, oy: -0.4 },
  tr: { ox: 0.4, oy: -0.4 },
  bl: { ox: -0.4, oy: 0.4 },
  br: { ox: 0.4, oy: 0.4 },
}

// A layout assigns every voice a start position (a POSITION_OFFSETS key).
// The single-spot layouts (center/tl/tr/bl/br) start every voice from the
// same point, so they move together at first and only diverge as each
// voice's own band pulls it apart from the others. Scatter spreads them
// out from the very first frame instead.
export const LAYOUTS = {
  center: { label: 'Center', positionFor: () => 'center' },
  tl: { label: 'Top Left', positionFor: () => 'tl' },
  tr: { label: 'Top Right', positionFor: () => 'tr' },
  bl: { label: 'Bottom Left', positionFor: () => 'bl' },
  br: { label: 'Bottom Right', positionFor: () => 'br' },
  scatter: {
    label: 'Scatter',
    positionFor: (voiceId) =>
      ({ kick: 'center', bass: 'tl', lowmid: 'tr', presence: 'bl', air: 'br' })[voiceId] ??
      'center',
  },
}

export const DEFAULT_LAYOUT = 'center'
