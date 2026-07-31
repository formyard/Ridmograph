<template>
  <div class="app">
    <header class="topbar">
      <h1 class="wordmark">Ridmograph</h1>
      <span class="tagline">audio-driven harmonograph</span>
    </header>

    <main class="stage">
      <RidmographCanvas ref="canvasRef" :analyzer="analyzer" :is-active="isActive" />
    </main>

    <footer class="deck">
      <div class="deck-group">
        <button class="btn" :class="{ active: mode === 'mic' }" @click="startMic">Mic</button>
        <label class="btn file-btn" :class="{ active: mode === 'file' }">
          File
          <input type="file" accept="audio/*" @change="onFileChange" hidden />
        </label>
        <button class="btn ghost" @click="stopAudio" :disabled="!mode">Stop</button>
      </div>

      <div class="deck-group readout" v-if="mode">
        <span>bass {{ bandsDisplay.bass }}</span>
        <span>mid {{ bandsDisplay.mid }}</span>
        <span>treble {{ bandsDisplay.treble }}</span>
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
import { harmonographToSVG, downloadSVG } from './harmonograph/exportSvg'

const analyzer = new AudioAnalyzer()
const canvasRef = ref(null)
const mode = ref(null)
const isActive = ref(false)
const bandsDisplay = reactive({ bass: '0.00', mid: '0.00', treble: '0.00' })

let readoutTimer = null

function startReadout() {
  clearInterval(readoutTimer)
  readoutTimer = setInterval(() => {
    const b = analyzer.getBands()
    bandsDisplay.bass = b.bass.toFixed(2)
    bandsDisplay.mid = b.mid.toFixed(2)
    bandsDisplay.treble = b.treble.toFixed(2)
  }, 120)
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

function onFileChange(e) {
  const file = e.target.files[0]
  if (!file) return
  analyzer.connectFile(file)
  mode.value = 'file'
  isActive.value = true
  startReadout()
  e.target.value = ''
}

function stopAudio() {
  analyzer.disconnect()
  mode.value = null
  isActive.value = false
  clearInterval(readoutTimer)
}

function resetTrace() {
  canvasRef.value?.reset()
}

function exportPNG() {
  canvasRef.value?.exportPNG('ridmograph')
}

function exportSVG() {
  const points = canvasRef.value?.getPoints() ?? []
  const size = canvasRef.value?.getSize() ?? { width: 800, height: 800 }
  const svg = harmonographToSVG(points, {
    width: size.width,
    height: size.height,
    background: '#f1eee6',
    stroke: '#353536',
  })
  downloadSVG(svg, 'ridmograph.svg')
}

onBeforeUnmount(() => {
  analyzer.disconnect()
  clearInterval(readoutTimer)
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
</style>
