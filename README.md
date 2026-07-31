# Ridmograph

A generative harmonograph driven by live audio. Ridmograph listens to a
microphone or an uploaded track and traces a continuously evolving
pendulum drawing where bass, mids, and treble shape the frequencies and
amplitudes of the pattern in real time — an audio "riddim" plotted by an
imaginary machine, in the spirit of a physical harmonograph.

The name is a contraction of *riddim* + *harmonograph*, deliberately
close in the mouth to *risograph* — the eventual plan is to export
drawings as print-ready SVGs and run a first zine through a risograph
printer.

Part of Studio FormYard's **Sowahsop** practice (generative code,
creative tooling).

## How it works

1. **Audio in** — `src/audio/AudioAnalyzer.js` wraps the Web Audio API.
   It accepts either a live mic stream or an uploaded file, and each
   frame returns normalized band levels: `bass`, `mid`, `treble`, `rms`.
2. **Harmonograph** — `src/harmonograph/Harmonograph.js` is a two-pendulum-pair
   harmonograph (`x(t)`, `y(t)` each the sum of two sine waves). Instead
   of the classic fixed frequencies + exponential decay, the pendulum
   frequencies and amplitude are continuously modulated by the current
   audio bands, so the drawing is "driven" for as long as sound plays
   rather than a single decaying swing.
3. **Canvas** — `src/components/RidmographCanvas.vue` runs a p5.js
   sketch in instance mode inside Vue, stepping the harmonograph once
   per frame and drawing a line segment from the previous point to the
   new one onto a persistent canvas (the trace is never cleared, so it
   accumulates across the whole listening session).
4. **Export** — PNG via p5's `saveCanvas`, and a separate SVG path
   builder (`src/harmonograph/exportSvg.js`) that reconstructs a clean
   vector path from the recorded points, independent of the raster
   canvas — the file you'd actually send to a riso printer.

## Getting started

```bash
npm install
npm run dev
```

Open the local dev URL, then either click **Mic** (grants mic
permission) or **File** (pick a local audio file) to start drawing.
**Export PNG** / **Export SVG** capture whatever the trace looks like
at that moment — you don't have to wait for playback to finish.

## Current state (v1)

- [x] Mic input
- [x] File input
- [x] Live audio-reactive harmonograph trace
- [x] PNG export
- [x] SVG export (print-ready vector path)
- [ ] Parameter controls (base frequencies, phase offsets, palette)
- [ ] Multiple pendulum "voices" / layered traces
- [ ] Session recording → replay a specific drawing deterministically
- [ ] Print-size presets (paper size, bleed, riso ink-count guidance)

## Tuning the pattern

The audio → pendulum mapping lives in `Harmonograph.step()`:

- `bass` → x-axis pendulum 1 frequency
- `mid`  → x-axis pendulum 2 *and* y-axis pendulum 1 frequency
- `treble` → y-axis pendulum 2 frequency, and how fast the pen advances
- `rms` (overall loudness) → amplitude scale, and line weight/opacity in
  the canvas component

The `base` frequencies in the constructor use intentionally close,
non-integer ratios (2.0 / 3.01 / 2.99 / 4.02) so the pattern is
interesting even at silence — worth experimenting with different base
ratios for different "character" before layering audio on top.

## Stack

Vue 3 + Vite, p5.js for the canvas/render loop, vanilla Web Audio API
for analysis (no audio framework — kept intentionally thin so it's easy
to swap in more detailed analysis, like onset detection, later).
