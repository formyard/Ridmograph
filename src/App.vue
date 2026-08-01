<template>
  <div class="app">
    <header class="topbar">
      <h1 class="wordmark">Ridmograph</h1>
      <span class="tagline">audio-driven harmonograph</span>
    </header>

    <main class="stage">
      <RidmographCanvas
        ref="canvasRef"
        :analyzer="analyzer"
        :is-active="isActive"
        :background-color="colors.background"
        :style-name="settings.style"
        :roughness-bias="settings.roughnessBias"
        :layout-name="settings.layout"
        :voices="voices"
      />
    </main>

    <footer class="deck">
      <div class="deck-group">
        <button class="btn" :class="{ active: mode === 'mic' }" @click="startMic">Mic</button>
        <label class="btn file-btn" :class="{ active: mode === 'file' }">
          File
          <input type="file" accept="audio/*" @change="onFileChange" hidden />
        </label>
        <button
          v-if="mode === 'file'"
          class="btn"
          :class="{ active: isActive }"
          @click="togglePlayback"
        >
          {{ isActive ? 'Pause' : 'Play' }}
        </button>
        <button class="btn ghost" @click="stopAudio" :disabled="!mode">Stop</button>
      </div>

      <div class="deck-group readout" v-if="mode === 'file'">
        <span>{{ timeDisplay.current }} / {{ timeDisplay.duration }}</span>
        <span>−{{ timeDisplay.remaining }}</span>
      </div>

      <div class="deck-group track-fields" v-if="mode === 'file'">
        <input
          class="text-input"
          v-model="track.title"
          placeholder="Title"
          aria-label="Track title"
        />
        <input
          class="text-input"
          v-model="track.artist"
          placeholder="Artist"
          aria-label="Track artist"
        />
      </div>

      <div class="deck-group readout" v-if="mode">
        <span>bass {{ bandsDisplay.bass }}</span>
        <span>mid {{ bandsDisplay.mid }}</span>
        <span>treble {{ bandsDisplay.treble }}</span>
      </div>

      <div class="deck-group colors">
        <label class="color-field">
          bg
          <input type="color" v-model="colors.background" />
        </label>
      </div>

      <div class="deck-group voices">
        <label
          v-for="preset in VOICE_PRESETS"
          :key="preset.id"
          class="voice-field"
          :class="{ off: !voiceById(preset.id).enabled }"
        >
          <input type="checkbox" v-model="voiceById(preset.id).enabled" />
          <input type="color" v-model="voiceById(preset.id).color" />
          {{ preset.label }}
        </label>
      </div>

      <div class="deck-group style-controls">
        <select class="select" v-model="settings.style">
          <option v-for="(entry, key) in GENERATORS" :key="key" :value="key">
            {{ entry.label }}
          </option>
        </select>
        <select class="select" v-model="settings.layout">
          <option v-for="(entry, key) in LAYOUTS" :key="key" :value="key">
            {{ entry.label }}
          </option>
        </select>
        <label class="color-field" title="Tempo drives this automatically — bias it smoother or rougher">
          smoother
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            v-model.number="settings.roughnessBias"
          />
          rougher
        </label>
      </div>

      <div class="deck-group">
        <button class="btn ghost" @click="resetTrace">Clear</button>
        <button class="btn" @click="exportPNG">Export PNG</button>
        <button class="btn" @click="exportSVG">Export SVG</button>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { ref, reactive, onBeforeUnmount } from 'vue'
import RidmographCanvas from './components/RidmographCanvas.vue'
import { AudioAnalyzer } from './audio/AudioAnalyzer'
import { readTrackTags } from './audio/readTags'
import { harmonographToSVG, downloadSVG } from './harmonograph/exportSvg'
import { GENERATORS, DEFAULT_STYLE, VOICE_PRESETS, LAYOUTS, DEFAULT_LAYOUT } from './harmonograph/generators'

const analyzer = new AudioAnalyzer()
// TEMPORARY debug hook — lets you inspect live AudioContext/audio-element
// state from DevTools console while diagnosing the silent-playback issue.
// Remove once that's resolved.
window.__debugAnalyzer = analyzer
analyzer.setOnEnded(() => {
  isActive.value = false
  clearInterval(readoutTimer)
})

const canvasRef = ref(null)
const mode = ref(null)
const isActive = ref(false)
const bandsDisplay = reactive({ bass: '0.00', mid: '0.00', treble: '0.00' })
const timeDisplay = reactive({ current: '0:00', duration: '0:00', remaining: '0:00' })
const colors = reactive({ background: '#f1eee6' })
// Pre-filled from the loaded file's ID3/MP4/FLAC tags where available
// (see readTrackTags), falling back to a cleaned-up filename — both
// fields stay freely editable afterward since tags are often missing or
// wrong for local rips.
const track = reactive({ title: '', artist: '' })
// Guards against a stale async tag read landing after a newer file (or
// user edit) has already taken its place — only the most recent
// onFileChange's tag lookup is allowed to write into `track`.
let trackLoadToken = 0
const settings = reactive({ style: DEFAULT_STYLE, roughnessBias: 0.5, layout: DEFAULT_LAYOUT })
// One entry per voice preset — all on by default so the multi-point
// synergy is visible immediately; toggle any off, or down to just one.
const voices = reactive(
  VOICE_PRESETS.map((preset) => ({ id: preset.id, enabled: true, color: preset.color })),
)
function voiceById(id) {
  return voices.find((v) => v.id === id)
}

let readoutTimer = null
let timeTimer = null

function formatTime(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return '0:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function startReadout() {
  clearInterval(readoutTimer)
  readoutTimer = setInterval(() => {
    const b = analyzer.getBands()
    bandsDisplay.bass = b.bass.toFixed(2)
    bandsDisplay.mid = b.mid.toFixed(2)
    bandsDisplay.treble = b.treble.toFixed(2)
  }, 120)
}

// Runs independently of play/pause so the transport readout stays live
// (and shows total duration) as soon as a file is loaded.
function startTimeReadout() {
  clearInterval(timeTimer)
  timeTimer = setInterval(() => {
    const { currentTime, duration } = analyzer.getTime()
    timeDisplay.current = formatTime(currentTime)
    timeDisplay.duration = formatTime(duration)
    timeDisplay.remaining = formatTime(duration != null ? duration - currentTime : null)
  }, 250)
}

async function startMic() {
  try {
    await analyzer.connectMic()
    mode.value = 'mic'
    isActive.value = true
    startReadout()
  } catch (err) {
    console.error('Microphone access failed:', err)
  }
}

// 'Artist - My Song Title (2019).mp3' -> 'Artist - My Song Title (2019)':
// just the raw stem, not an attempt to actually split out an artist —
// that's what the ID3 read below is for, when it finds one.
function titleFromFilename(filename) {
  return filename.replace(/\.[^./]+$/, '')
}

function onFileChange(e) {
  const file = e.target.files[0]
  if (!file) return

  const token = ++trackLoadToken
  track.title = titleFromFilename(file.name)
  track.artist = ''

  readTrackTags(file).then((tags) => {
    if (token !== trackLoadToken) return // a newer file loaded meanwhile
    if (tags.title) track.title = tags.title
    if (tags.artist) track.artist = tags.artist
  })

  analyzer.connectFile(file)
  mode.value = 'file'
  isActive.value = false // loaded but paused — press Play to listen and draw together
  startTimeReadout()
  e.target.value = ''
}

async function togglePlayback() {
  if (isActive.value) {
    analyzer.pause()
    isActive.value = false
    clearInterval(readoutTimer)
  } else {
    try {
      await analyzer.play()
      isActive.value = true
      startReadout()
    } catch (err) {
      console.error('Playback failed:', err)
    }
  }
}

function stopAudio() {
  analyzer.disconnect()
  mode.value = null
  isActive.value = false
  clearInterval(readoutTimer)
  clearInterval(timeTimer)
}

function resetTrace() {
  canvasRef.value?.reset()
}

// Strips characters that are invalid (or awkward) in a filename across
// platforms — title/artist can be free-typed or come from tags, so
// either could contain slashes, colons, etc.
function sanitizeForFilename(s) {
  return s
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
}

// 'ridmograph' alone when there's no track loaded (mic mode, or before
// any file's been picked); otherwise 'Title - Artist' with either part
// dropped if it's empty, plus the track length so exports from the same
// song at different points don't collide.
function exportBaseName() {
  const title = sanitizeForFilename(track.title)
  const artist = sanitizeForFilename(track.artist)
  const parts = [title, artist].filter(Boolean)
  if (!parts.length) return 'ridmograph'
  const length = timeDisplay.duration !== '0:00' ? timeDisplay.duration : ''
  return [parts.join(' - '), length].filter(Boolean).join(' - ')
}

function exportPNG() {
  canvasRef.value?.exportPNG(exportBaseName())
}

function exportSVG() {
  const layers = canvasRef.value?.getLayers() ?? []
  const size = canvasRef.value?.getSize() ?? { width: 800, height: 800 }
  const svg = harmonographToSVG(layers, {
    width: size.width,
    height: size.height,
    background: colors.background,
    title: track.title,
    artist: track.artist,
    length: timeDisplay.duration !== '0:00' ? timeDisplay.duration : '',
  })
  downloadSVG(svg, `${exportBaseName()}.svg`)
}

onBeforeUnmount(() => {
  analyzer.disconnect()
  clearInterval(readoutTimer)
  clearInterval(timeTimer)
})
</script>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #f1eee6;
  color: #353536;
}

.topbar {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  padding: 1.25rem 1.5rem 0.75rem;
}

.wordmark {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 1.1rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  margin: 0;
}

.tagline {
  font-size: 0.8rem;
  color: #8a8580;
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
}

.stage {
  flex: 1;
  min-height: 0;
  margin: 0 1.5rem;
  border: 1px solid #d8d3c8;
}

.deck {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem 1.5rem 1.5rem;
  flex-wrap: wrap;
}

.deck-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.readout {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.75rem;
  color: #8a8580;
  gap: 0.9rem;
}

.btn {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.75rem;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  padding: 0.55rem 0.9rem;
  border: 1px solid #353536;
  background: #353536;
  color: #f1eee6;
  cursor: pointer;
  transition: opacity 0.15s ease;
}

.btn.ghost {
  background: transparent;
  color: #353536;
}

.btn.active {
  background: #8e1f2c;
  border-color: #8e1f2c;
}

.btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.file-btn {
  display: inline-flex;
  align-items: center;
}

.colors {
  gap: 0.75rem;
}

.color-field {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.75rem;
  color: #8a8580;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.color-field input[type='color'] {
  width: 1.6rem;
  height: 1.6rem;
  padding: 0;
  border: 1px solid #353536;
  background: none;
  cursor: pointer;
}

.style-controls {
  gap: 0.75rem;
}

.track-fields {
  gap: 0.5rem;
}

.text-input {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.75rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid #d8d3c8;
  background: transparent;
  color: #353536;
  width: 9rem;
}

.text-input::placeholder {
  color: #8a8580;
}

.text-input:focus {
  outline: none;
  border-color: #353536;
}

.select {
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  padding: 0.4rem 0.5rem;
  border: 1px solid #353536;
  background: transparent;
  color: #353536;
  cursor: pointer;
}

.color-field input[type='range'] {
  width: 5.5rem;
  accent-color: #353536;
}

.voices {
  gap: 0.9rem;
  flex-wrap: wrap;
}

.voice-field {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  font-size: 0.7rem;
  color: #353536;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  cursor: pointer;
  opacity: 1;
  transition: opacity 0.15s ease;
}

.voice-field.off {
  opacity: 0.4;
}

.voice-field input[type='checkbox'] {
  accent-color: #353536;
  cursor: pointer;
}

.voice-field input[type='color'] {
  width: 1.3rem;
  height: 1.3rem;
  padding: 0;
  border: 1px solid #353536;
  background: none;
  cursor: pointer;
}
</style>
