// AudioAnalyzer: framework-agnostic wrapper around the Web Audio API.
// Supports live mic input or an uploaded file, and exposes simple
// band-averaged levels (bass / mid / treble / rms) that the harmonograph
// uses each frame to modulate its pendulum frequencies and amplitudes.

export class AudioAnalyzer {
  constructor({ fftSize = 2048, smoothing = 0.8 } = {}) {
    this.fftSize = fftSize
    this.smoothing = smoothing

    this.audioCtx = null
    this.analyser = null
    this.sourceNode = null
    this.freqData = null
    this.timeData = null

    this.mode = null // 'mic' | 'file' | null
    this.audioEl = null
    this._micStream = null
  }

  _ensureContext() {
    if (this.audioCtx) return
    this.audioCtx = new (window.AudioContext || window.webkitAudioContext)()
    this.analyser = this.audioCtx.createAnalyser()
    this.analyser.fftSize = this.fftSize
    this.analyser.smoothingTimeConstant = this.smoothing
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount)
    this.timeData = new Uint8Array(this.analyser.fftSize)
  }

  async connectMic() {
    this.disconnect()
    this._ensureContext()
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    this._micStream = stream
    this.sourceNode = this.audioCtx.createMediaStreamSource(stream)
    this.sourceNode.connect(this.analyser)
    this.mode = 'mic'
  }

  connectFile(file) {
    this.disconnect()
    this._ensureContext()
    const url = URL.createObjectURL(file)
    const audioEl = new Audio(url)
    audioEl.crossOrigin = 'anonymous'
    this.audioEl = audioEl

    this.sourceNode = this.audioCtx.createMediaElementSource(audioEl)
    this.sourceNode.connect(this.analyser)
    // route to speakers too, since a file should be audible while it draws
    this.analyser.connect(this.audioCtx.destination)

    audioEl.play()
    this.mode = 'file'
  }

  disconnect() {
    if (this._micStream) {
      this._micStream.getTracks().forEach((t) => t.stop())
      this._micStream = null
    }
    if (this.audioEl) {
      this.audioEl.pause()
      this.audioEl.src = ''
      this.audioEl = null
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect()
      } catch {
        // already disconnected, ignore
      }
      this.sourceNode = null
    }
    this.mode = null
  }

  /**
   * Returns normalized (0..1) band levels for the current audio frame.
   * Bands are rough perceptual buckets, not musically precise crossovers:
   *   bass    20Hz  - 250Hz
   *   mid     250Hz - 4000Hz
   *   treble  4000Hz - 14000Hz
   */
  getBands() {
    if (!this.analyser) return { bass: 0, mid: 0, treble: 0, rms: 0 }

    this.analyser.getByteFrequencyData(this.freqData)
    this.analyser.getByteTimeDomainData(this.timeData)

    const nyquist = this.audioCtx.sampleRate / 2
    const binHz = nyquist / this.freqData.length

    const bandAvg = (loHz, hiHz) => {
      const loBin = Math.max(0, Math.floor(loHz / binHz))
      const hiBin = Math.min(this.freqData.length - 1, Math.ceil(hiHz / binHz))
      let sum = 0
      let count = 0
      for (let i = loBin; i <= hiBin; i++) {
        sum += this.freqData[i]
        count++
      }
      return count ? sum / count / 255 : 0
    }

    const bass = bandAvg(20, 250)
    const mid = bandAvg(250, 4000)
    const treble = bandAvg(4000, 14000)

    let sumSq = 0
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128
      sumSq += v * v
    }
    const rms = Math.sqrt(sumSq / this.timeData.length)

    return { bass, mid, treble, rms }
  }
}
