<template>
  <div class="canvas-wrap" ref="wrapRef"></div>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import p5 from 'p5'
import {
  GENERATORS,
  DEFAULT_STYLE,
  VOICE_PRESETS,
  POSITION_OFFSETS,
  LAYOUTS,
  DEFAULT_LAYOUT,
  voiceSignature,
  attractorSignature,
} from '../harmonograph/generators'
import { ReactionDiffusion } from '../harmonograph/ReactionDiffusion'

const REACTION_DIFFUSION_STYLE = 'reactionDiffusion'
// Sim-steps run per drawn frame — benchmarked at ~0.53ms/step for a
// 160x100 grid (Node/V8, a reasonable proxy for browser V8's JIT), so 8
// steps is ~4.2ms of the ~16.6ms/frame budget at 60fps, leaving headroom
// for everything else. Gray-Scott patterns evolve gradually regardless,
// so fewer steps/frame just means slower visual evolution, not a
// functional problem — raise this if the pattern feels sluggish and
// frame timing allows it.
const RD_STEPS_PER_FRAME = 8

const props = defineProps({
  analyzer: { type: Object, required: true },
  isActive: { type: Boolean, default: false },
  backgroundColor: { type: String, default: '#f1eee6' },
  styleName: { type: String, default: DEFAULT_STYLE },
  // Bias on top of the live tempo-driven pace, not an absolute value:
  // 0.5 is neutral (pure tempo), push toward 0/1 to lean smooth/rough
  // regardless of what the track is doing.
  roughnessBias: { type: Number, default: 0.5 },
  layoutName: { type: String, default: DEFAULT_LAYOUT },
  // [{ id, enabled, color }] — one entry per VOICE_PRESETS id.
  voices: { type: Array, required: true },
})

const wrapRef = ref(null)
let p5Instance = null
let resizeObserver = null
let canvasReady = false

// id -> { generator, ox, oy } — ox/oy are pixel offsets from canvas
// center for this voice's start position (center / one of 4 corners).
// Empty (unused) whenever styleName is reactionDiffusion — see rdSim.
let voiceStates = new Map()

// The shared Gray-Scott simulation for the reactionDiffusion style — one
// instance total, not one per voice (see ReactionDiffusion.js's own
// comment for why). rdBuffer is the small offscreen p5.Graphics its grid
// gets rendered into each frame before being blitted, scaled up, onto the
// main canvas; created lazily on first use since it needs a live p5
// instance. Both live outside any generator's contract entirely.
let rdSim = null
let rdBuffer = null

// Fewer sub-steps per drawn frame reads as more faceted/sketchy; more
// sub-steps trace a smoother curve. This is the other half of "roughness"
// alongside each generator's own configureRoughness().
function substepsForRoughness(roughness) {
  // Floored at 3 rather than 1: at 1 substep, a single line segment spans
  // a whole drawn frame's worth of curve travel, which reads as an
  // isolated stray straight line rather than a stylistically jagged
  // facet. roughness 0 -> 10 substeps, 1 -> 3.
  return Math.round(10 - roughness * 7)
}

function positionOffsetFor(voiceId, layoutKey, w, h) {
  const layout = LAYOUTS[layoutKey] ?? LAYOUTS[DEFAULT_LAYOUT]
  const { ox, oy } = POSITION_OFFSETS[layout.positionFor(voiceId)]
  return { ox: ox * (w / 2), oy: oy * (h / 2) }
}

// Tempo (how rhythmically busy the track is right now) is the primary
// driver of mark character; zcr (see AudioAnalyzer.getSpectralFeatures)
// adds a second, tempo-independent "noisy/percussive vs. clean" axis —
// a held distorted chord should read as jagged even though it isn't
// rhythmically busy. Weighted 70/30 toward tempo as a first pass; the
// manual slider biases the combined result up/down.
function effectiveRoughness(tempoPace, bias, zcr = 0) {
  return Math.min(1, Math.max(0, tempoPace * 0.7 + zcr * 0.3 + (bias - 0.5)))
}

// Minimal RGB<->HSL, kept independent of p5's colorMode (switching that
// globally would affect every other stroke() call on the instance) —
// used to hue-shift each voice's configured color by the spectral
// centroid without touching its saturation/lightness.
function rgbToHsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h * 60, s, l]
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const hn = h / 360
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ]
}

// centroid 0 (bass-heavy/dark) .. 1 (treble-heavy/bright) shifts hue
// down/up by up to 18deg from the voice's configured color — subtle
// enough to still read as "that voice's color," not a full retint.
function centroidHueShift([r, g, b], centroid) {
  const [h, s, l] = rgbToHsl(r, g, b)
  const shifted = (h + (centroid - 0.5) * 36 + 360) % 360
  return hslToRgb(shifted, s, l)
}

// Grid resolution independent of canvas pixel size — a fixed sim
// resolution upscaled via p.image() looks fine (Gray-Scott patterns are
// inherently low-frequency) and means window resizes never need to touch
// the simulation at all, unlike every other style's per-voice generator
// width/height. Aspect-matched to the canvas so patterns don't stretch
// into ellipses; clamped so extreme aspect ratios can't blow up the
// per-step cost.
function reactionDiffusionGridSize(w, h) {
  const gridHeight = 100
  const gridWidth = Math.max(100, Math.min(220, Math.round(gridHeight * (w / h))))
  return { gridWidth, gridHeight }
}

function createVoiceStates(styleKey, layoutKey, w, h) {
  if (styleKey === REACTION_DIFFUSION_STYLE) {
    rdSim = new ReactionDiffusion(reactionDiffusionGridSize(w, h))
    rdBuffer = null // recreated lazily at the new grid size on next draw
    return new Map()
  }
  const map = new Map()
  VOICE_PRESETS.forEach((preset, index) => {
    const entry = GENERATORS[styleKey] ?? GENERATORS[DEFAULT_STYLE]
    // Each generator only reads the baseOverride keys it understands
    // (f1..f4/p1..p3 for Harmonograph, a/b/c/d for StrangeAttractor) and
    // ignores the rest, so merging both signatures here is simpler than
    // branching on styleKey to pick the right one.
    const generator = entry.create({
      width: w,
      height: h,
      baseOverride: { ...voiceSignature(index, preset), ...attractorSignature(index) },
    })
    generator.configureRoughness?.(effectiveRoughness(0, props.roughnessBias))
    map.set(preset.id, { generator, ...positionOffsetFor(preset.id, layoutKey, w, h) })
  })
  return map
}

// Converts '#rrggbb' to [r, g, b] — the color pickers give us hex, p5's
// stroke() wants numeric channels so we can vary the alpha per frame.
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function voiceConfig(id) {
  return props.voices.find((v) => v.id === id)
}

// Neutral dark tone shared with the app's own text/button color
// (App.vue's #353536) rather than any per-voice color — this style is
// deliberately monochrome (see ReactionDiffusion.js's header comment for
// why coloring it per-voice isn't worth the extra complexity for a first
// version).
const RD_INK_RGB = [0x35, 0x35, 0x36]

// Special-cased draw path for the reactionDiffusion style — runs the
// shared simulation, injects each enabled voice's level/onset at its own
// layout position, and renders by overwriting the whole canvas each
// frame (not accumulating a persistent trace the way every other style
// does; a chemical field is watched evolving, not trailed).
function drawReactionDiffusion(p) {
  if (!rdSim) return
  if (!rdBuffer || rdBuffer.width !== rdSim.gridWidth || rdBuffer.height !== rdSim.gridHeight) {
    rdBuffer?.remove()
    rdBuffer = p.createGraphics(rdSim.gridWidth, rdSim.gridHeight)
    rdBuffer.pixelDensity(1)
    // createGraphics() attaches its own visible <canvas> to the page by
    // default — this buffer is only ever read from (via loadPixels) and
    // blitted into the main canvas via p.image(), never meant to be seen
    // on its own. p5.Graphics doesn't expose .hide() in this p5 version,
    // so drop to the raw DOM canvas element directly.
    rdBuffer.canvas.style.display = 'none'
  }

  const readings = props.analyzer.getVoiceReadings(VOICE_PRESETS)
  const tempoPace = props.analyzer.getTempoPace()

  for (const preset of VOICE_PRESETS) {
    const config = voiceConfig(preset.id)
    if (!config?.enabled) continue
    const reading = readings[preset.id]
    if (!reading) continue

    // Deliberately always 'scatter' here regardless of props.layoutName:
    // verified via simulation that a single shared injection point (what
    // every other layout, including the default 'center', collapses all
    // 5 voices onto) settles into one small stable spike and stays there
    // — mathematically correct Gray-Scott behavior, just visually inert.
    // Five spread-out points instead produce five distinct blooms plus a
    // livelier shared background immediately, without needing to wait on
    // a slow instability that may not even arrive within a normal
    // viewing window. The layout dropdown's per-voice starting-position
    // concept doesn't really carry over to a shared field like this one
    // anyway.
    const { ox, oy } = positionOffsetFor(preset.id, 'scatter', p.width, p.height)
    const gx = rdSim.gridWidth / 2 + (ox / p.width) * rdSim.gridWidth
    const gy = rdSim.gridHeight / 2 + (oy / p.height) * rdSim.gridHeight

    // A continuous trickle from level, plus a bigger one-off burst on
    // this voice's own onset — same "ambient + hit" shape as kick()
    // elsewhere, just expressed as injection amount instead of impulse.
    // 0.3/0.9 rather than a smaller-looking 0.05/0.6: Gray-Scott's
    // reaction term (u*v*v) is negligible until V concentration crosses
    // a real threshold — verified empirically that weaker continuous
    // injection just diffuses/decays away as a smooth blurry blob and
    // never actually triggers pattern formation (fingering/spots), no
    // matter how long it runs.
    const amount = reading.level * 0.3 + (reading.onset ? reading.onsetStrength * 0.9 : 0)
    if (amount > 0) rdSim.inject(gx, gy, amount, 4)
  }

  // Feed/kill drift gently with tempo so the pattern family itself
  // shifts with the track's energy, not just where it's being fed —
  // kept to a narrow band around the "coral" starting point (see
  // ReactionDiffusion.js's reset()) since, like StrangeAttractor's
  // a/b/c/d, Gray-Scott is sensitive enough that a wide swing can walk
  // the pattern into a boring dead state rather than a livelier one.
  const feedTarget = 0.035 + tempoPace * 0.01
  const killTarget = 0.06 - tempoPace * 0.004
  for (let i = 0; i < RD_STEPS_PER_FRAME; i++) rdSim.step(feedTarget, killTarget)

  const [bgR, bgG, bgB] = hexToRgb(props.backgroundColor)
  const [inkR, inkG, inkB] = RD_INK_RGB
  rdBuffer.loadPixels()
  const px = rdBuffer.pixels
  const v = rdSim.v
  for (let i = 0; i < v.length; i++) {
    const t = v[i]
    const o = i * 4
    px[o] = bgR + (inkR - bgR) * t
    px[o + 1] = bgG + (inkG - bgG) * t
    px[o + 2] = bgB + (inkB - bgB) * t
    px[o + 3] = 255
  }
  rdBuffer.updatePixels()

  // Every other style leaves the main canvas in blendMode(MULTIPLY) (see
  // paintBackground()) so accumulating translucent strokes mix like ink.
  // This style doesn't accumulate anything — it fully overwrites the
  // canvas each frame — so it needs plain BLEND here; under MULTIPLY,
  // p.image() would multiply this frame's pixels against every previous
  // frame's already-drawn result instead of replacing it, compounding
  // darker and darker until the whole canvas crushes to black within a
  // few seconds (which is exactly what happened before this was here).
  p.blendMode(p.BLEND)
  // p.image()'s default smoothing interpolates the ~6-7x upscale from
  // the low-res sim grid to full canvas size — at that scale factor it
  // blurs away the pattern's actual fingering/spot detail into a
  // featureless soft blob (confirmed: the simulation's own V values had
  // real spatial structure matching a hand-built reference model, but
  // none of it survived the smoothed blit). noSmooth() here keeps each
  // grid cell a crisp block instead, restored right after so it doesn't
  // leak into other styles' anti-aliased line/point rendering.
  p.noSmooth()
  p.image(rdBuffer, 0, 0, p.width, p.height)
  p.smooth()
}

// p5's default BLEND compositing means each new translucent stroke
// partially overwrites what's underneath, so many differently-colored
// overlapping strokes drift toward gray/brown rather than mixing like
// ink. MULTIPLY keeps hues intact and only darkens where strokes
// overlap — closer to how layered ink/paint actually reads. background()
// itself needs plain BLEND (MULTIPLY against nothing would do nothing
// useful), so this always restores MULTIPLY right after filling it.
function paintBackground(pInstance, color) {
  pInstance.blendMode(pInstance.BLEND)
  pInstance.background(color)
  pInstance.blendMode(pInstance.MULTIPLY)
}

function exportPNG(filename = 'ridmograph') {
  if (p5Instance) p5Instance.saveCanvas(filename, 'png')
}

// The trace is a persistent raster (never cleared frame to frame), so a
// background color change only takes effect here, on the next Clear —
// applying it live would wipe whatever's already drawn.
function reset() {
  for (const state of voiceStates.values()) state.generator.reset()
  rdSim?.reset()
  if (p5Instance) {
    paintBackground(p5Instance, props.backgroundColor)
  }
}

defineExpose({
  exportPNG,
  reset,
  // One layer per voice, for SVG export — each keeps its own offset/color.
  // For reactionDiffusion, voiceStates is intentionally empty (see
  // createVoiceStates), so every layer here naturally comes out with an
  // empty points array — SVG export ends up just a background rect, a
  // deliberate no-op rather than a bug, since there are no vector points
  // to export from a chemical field.
  getLayers: () =>
    VOICE_PRESETS.map((preset) => {
      const state = voiceStates.get(preset.id)
      const config = voiceConfig(preset.id)
      return {
        points: state?.generator.points ?? [],
        offsetX: state?.ox ?? 0,
        offsetY: state?.oy ?? 0,
        stroke: config?.color ?? preset.color,
      }
    }),
  getSize: () => ({ width: p5Instance?.width ?? 0, height: p5Instance?.height ?? 0 }),
})

const FRAME_DT = 0.02

onMounted(() => {
  const sketch = (p) => {
    p.setup = () => {
      const w = wrapRef.value.clientWidth
      const h = wrapRef.value.clientHeight
      p.createCanvas(w, h)
      paintBackground(p, props.backgroundColor)
      voiceStates = createVoiceStates(props.styleName, props.layoutName, w, h)
      canvasReady = true
    }

    p.draw = () => {
      if (!props.isActive || !canvasReady) return

      if (props.styleName === REACTION_DIFFUSION_STYLE) {
        drawReactionDiffusion(p)
        return
      }

      const readings = props.analyzer.getVoiceReadings(VOICE_PRESETS)
      const cx = p.width / 2
      const cy = p.height / 2

      // Fast, rhythmically dense passages pull toward jagged/quick marks;
      // slow, sparse ones toward smooth/long ones — measured live from the
      // track rather than fixed for the whole session. zcr adds a second,
      // tempo-independent push toward jagged for noisy/distorted passages.
      const tempoPace = props.analyzer.getTempoPace()
      const spectral = props.analyzer.getSpectralFeatures()
      const roughness = effectiveRoughness(tempoPace, props.roughnessBias, spectral.zcr)
      const substeps = substepsForRoughness(roughness)
      const ink = (GENERATORS[props.styleName] ?? GENERATORS[DEFAULT_STYLE]).ink

      for (const preset of VOICE_PRESETS) {
        const config = voiceConfig(preset.id)
        if (!config?.enabled) continue

        const state = voiceStates.get(preset.id)
        const reading = readings[preset.id]
        if (!state || !reading) continue

        state.generator.configureRoughness?.(roughness)
        if (reading.onset) state.generator.kick(reading.onsetStrength)

        const [ir, ig, ib] = centroidHueShift(hexToRgb(config.color), spectral.centroid)

        // Ring-mode generators (RadialSpectrum) take the whole current
        // spectrum slice instead of one band level, and each step() call
        // only advances a few vertices around the ring rather than
        // advancing time — but they still get the same roughness-driven
        // substep count as every other generator. Handing them a full
        // ring's worth of substeps in one frame would sweep the entire
        // circle in ~16ms and read as an instantly-filled disc; pacing
        // them like a curve generator is what lets the rose build up
        // gradually over many frames instead.
        const isRingMode = typeof state.generator.ringSize === 'number'
        const ringBins = isRingMode
          ? props.analyzer.getVoiceBins(preset.lo, preset.hi, state.generator.ringSize)
          : null

        // Point-cloud generators (StrangeAttractor) plot each iteration
        // as its own dot rather than connecting consecutive ones with a
        // line — a chaotic map's classic recognizable shape comes from
        // scattered points; connecting every iteration, including the
        // occasional larger jump near the map's folds, would read as a
        // scribbly mess instead.
        const isPointCloud = state.generator.pointCloud === true

        // Sub-stepping: compute several small points per drawn frame
        // instead of one big jump, so each straight p.line() segment only
        // covers a tiny slice of the curve's bend. Fewer sub-steps (high
        // roughness) makes that faceting visible on purpose.
        for (let i = 0; i < substeps; i++) {
          const prev = state.generator.points[state.generator.points.length - 1]
          const stepLevel = isRingMode ? ringBins : reading.level
          const point = state.generator.step(stepLevel, FRAME_DT / substeps)
          // energy = this instant's band level plus any decaying kick
          // impulse, so a hit visibly thickens/darkens the mark as it
          // happens rather than only the frame's average level.
          const intensity = Math.min(1, point.energy / 1.2)
          if (isPointCloud) {
            p.stroke(ir, ig, ib, ink.alphaBase + intensity * ink.alphaRange)
            p.strokeWeight(ink.strokeMin + intensity * ink.strokeRange)
            p.point(point.x + cx + state.ox, point.y + cy + state.oy)
          } else if (prev) {
            p.stroke(ir, ig, ib, ink.alphaBase + intensity * ink.alphaRange)
            p.strokeWeight(ink.strokeMin + intensity * ink.strokeRange)
            p.line(
              prev.x + cx + state.ox,
              prev.y + cy + state.oy,
              point.x + cx + state.ox,
              point.y + cy + state.oy,
            )
          }
        }
      }
    }
  }

  p5Instance = new p5(sketch, wrapRef.value)

  // The container can change size from our own layout (e.g. the deck
  // growing new rows when a file loads), not just the browser window
  // resizing — a plain window 'resize' listener misses that entirely.
  resizeObserver = new ResizeObserver(([entry]) => {
    // ResizeObserver's first callback can fire before p5's own async
    // setup() has created its renderer — calling resizeCanvas()/background()
    // that early throws inside p5. Skip until setup has actually run.
    if (!p5Instance || !canvasReady) return
    const { width: w, height: h } = entry.contentRect
    if (w === 0 || h === 0) return
    if (Math.round(w) === p5Instance.width && Math.round(h) === p5Instance.height) return
    // resizeCanvas() clears to p5's own default gray, not our background —
    // repaint and keep each voice's bounds in sync with the new size.
    p5Instance.resizeCanvas(w, h)
    paintBackground(p5Instance, props.backgroundColor)
    for (const preset of VOICE_PRESETS) {
      const state = voiceStates.get(preset.id)
      if (!state) continue
      state.generator.width = w
      state.generator.height = h
      Object.assign(state, positionOffsetFor(preset.id, props.layoutName, w, h))
    }
  })
  resizeObserver.observe(wrapRef.value)
})

// Switching styles or layout swaps in fresh generators for every voice and
// clears the canvas — mixing two arrangements/systems on one raster would
// just look like noise, so either change is treated as a new session.
watch(
  () => [props.styleName, props.layoutName],
  ([styleKey, layoutKey]) => {
    if (!p5Instance) return
    voiceStates = createVoiceStates(styleKey, layoutKey, p5Instance.width, p5Instance.height)
    paintBackground(p5Instance, props.backgroundColor)
  },
)

onBeforeUnmount(() => {
  canvasReady = false
  resizeObserver?.disconnect()
  if (p5Instance) p5Instance.remove()
})
</script>

<style scoped>
.canvas-wrap {
  width: 100%;
  height: 100%;
}
</style>
