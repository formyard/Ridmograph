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
    this._onEnded = null

    // Per-voice onset-detector state, keyed by whatever id the caller
    // passes to getVoiceReadings(). Each entry tracks a slow trailing
    // average of that band's level; a fast spike above it reads as a hit.
    this._onsetState = new Map()
    this._lastReadingTime = null

    // Rolling buffer of recent onset timestamps, pooled across every band
    // getVoiceReadings() checks — the basis for getTempoPace(). A short
    // shared cooldown collapses one drum hit's energy landing in two
    // adjacent bands into a single tempo "beat" instead of two.
    this._tempoOnsetTimes = []
    this._tempoCooldownUntil = 0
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

  // Loads the file and wires it up, but does not start playback — call
  // play() once the caller is ready to listen and draw at the same time.
  connectFile(file) {
    this.disconnect()
    this._ensureContext()
    const url = URL.createObjectURL(file)
    const audioEl = new Audio(url)
    audioEl.crossOrigin = 'anonymous'
    audioEl.addEventListener('ended', () => this._onEnded?.())
    this.audioEl = audioEl

    this.sourceNode = this.audioCtx.createMediaElementSource(audioEl)
    this.sourceNode.connect(this.analyser)
    // route to speakers too, since a file should be audible while it draws
    this.analyser.connect(this.audioCtx.destination)

    this.mode = 'file'
  }

  /** Registers a callback fired when the current file finishes playing. */
  setOnEnded(callback) {
    this._onEnded = callback
  }

  // Safari specifically needs resume() to actually finish before playback
  // starts — if audioEl.play() fires while the context is still waking up,
  // Safari lets the element's clock advance normally (so currentTime looks
  // fine) but never routes any audio to the speakers, silently, for the
  // rest of that playback. Chrome tolerates the race; Safari doesn't.
  //
  // Always resume() rather than gating on `audioCtx.state === 'suspended'`:
  // the context here can be created well before this call (in
  // connectFile(), triggered by the file-picker's 'change' event, not by
  // the Play button's own click) — by the time Play is actually pressed,
  // Safari has been seen to already report state as 'running' while the
  // graph isn't really attached to output yet, silently skipping the one
  // resume() call that would have finished that attachment. resume() on
  // an already-running context just resolves immediately, so this is a
  // no-op cost anywhere else.
  async play() {
    await this.audioCtx?.resume()
    if (this.audioEl?.ended) this.audioEl.currentTime = 0
    await this.audioEl?.play()
  }

  pause() {
    this.audioEl?.pause()
  }

  /** Playback position for the current file, or nulls in mic mode / before metadata loads. */
  getTime() {
    if (!this.audioEl || Number.isNaN(this.audioEl.duration)) {
      return { currentTime: null, duration: null }
    }
    return { currentTime: this.audioEl.currentTime, duration: this.audioEl.duration }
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

  _bandAvg(loHz, hiHz) {
    const nyquist = this.audioCtx.sampleRate / 2
    const binHz = nyquist / this.freqData.length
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

  /**
   * Splits [loHz, hiHz] into `count` equal sub-bands and returns their
   * normalized (0..1) magnitude averages, most-recently-fetched frame —
   * same bin math as _bandAvg, just resolved into multiple sub-bands
   * instead of one grand average. For generators that want the actual
   * shape of a band's spectrum (e.g. a radial/rose plot) rather than a
   * single flattened level.
   */
  getVoiceBins(loHz, hiHz, count) {
    if (!this.analyser) return new Array(count).fill(0)
    const nyquist = this.audioCtx.sampleRate / 2
    const binHz = nyquist / this.freqData.length
    const loBin = Math.max(0, Math.floor(loHz / binHz))
    const hiBin = Math.min(this.freqData.length - 1, Math.ceil(hiHz / binHz))
    const span = Math.max(1, hiBin - loBin + 1)

    const bins = new Array(count)
    for (let i = 0; i < count; i++) {
      const segStart = loBin + Math.floor((i * span) / count)
      const segEnd = loBin + Math.floor(((i + 1) * span) / count)
      let sum = 0
      let n = 0
      for (let b = segStart; b < Math.max(segEnd, segStart + 1) && b <= hiBin; b++) {
        sum += this.freqData[b]
        n++
      }
      bins[i] = n ? sum / n / 255 : 0
    }
    return bins
  }

  /**
   * Whole-signal spectral character for the current frame, independent of
   * any one voice's band — a second axis alongside level/onset/tempo for
   * generators that want more than "how loud."
   *   centroid: frequency-weighted "center of mass" of the spectrum,
   *     log-normalized across ~20Hz-16kHz (0 = energy concentrated low,
   *     1 = concentrated high) — a cheap brightness/timbre proxy.
   *   zcr: fraction of adjacent time-domain samples that cross zero — a
   *     cheap noisiness/percussiveness proxy independent of tempo (e.g. a
   *     held distorted chord reads as high zcr but low tempo pace).
   */
  getSpectralFeatures() {
    if (!this.analyser) return { centroid: 0, zcr: 0 }

    this.analyser.getByteFrequencyData(this.freqData)
    this.analyser.getByteTimeDomainData(this.timeData)

    const nyquist = this.audioCtx.sampleRate / 2
    const binHz = nyquist / this.freqData.length
    let weightedSum = 0
    let magSum = 0
    for (let i = 0; i < this.freqData.length; i++) {
      const mag = this.freqData[i] / 255
      weightedSum += i * binHz * mag
      magSum += mag
    }
    const centroidHz = magSum ? weightedSum / magSum : 20
    const centroid = Math.min(
      1,
      Math.max(
        0,
        (Math.log(Math.max(centroidHz, 20)) - Math.log(20)) / (Math.log(16000) - Math.log(20)),
      ),
    )

    let crossings = 0
    for (let i = 1; i < this.timeData.length; i++) {
      if ((this.timeData[i] - 128) * (this.timeData[i - 1] - 128) < 0) crossings++
    }
    const zcr = crossings / this.timeData.length

    return { centroid, zcr }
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

    const bass = this._bandAvg(20, 250)
    const mid = this._bandAvg(250, 4000)
    const treble = this._bandAvg(4000, 14000)

    let sumSq = 0
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128
      sumSq += v * v
    }
    const rms = Math.sqrt(sumSq / this.timeData.length)

    return { bass, mid, treble, rms }
  }

  /**
   * Per-voice band levels plus onset detection: for each preset
   * { id, lo, hi }, returns { [id]: { level, onset, onsetStrength } }.
   * `level` is the same kind of 0..1 band average as getBands(). `onset`
   * is true for exactly the frame a hit is detected in that band — a
   * spike well above the band's own recent trailing average, so a voice
   * can react to a specific note/hit rather than just the overall trend.
   */
  getVoiceReadings(presets) {
    const readings = {}
    if (!this.analyser) {
      for (const { id } of presets) readings[id] = { level: 0, onset: false, onsetStrength: 0 }
      return readings
    }

    // getBands() already refreshed freqData/timeData if called this frame;
    // refresh again here too since voice presets use their own Hz ranges.
    this.analyser.getByteFrequencyData(this.freqData)

    const now = performance.now()
    const dt = this._lastReadingTime == null ? 0.02 : (now - this._lastReadingTime) / 1000
    this._lastReadingTime = now

    const AVG_TAU = 0.4 // how slowly the "recent normal" baseline follows the level
    const SPIKE_RATIO = 1.5 // level must exceed baseline by this factor
    const MIN_LEVEL = 0.1 // ...and clear this floor, so silence never "onsets"
    const RETRIGGER_MS = 90 // minimum gap between onsets in the same band

    const alpha = 1 - Math.exp(-dt / AVG_TAU)

    for (const { id, lo, hi } of presets) {
      const level = this._bandAvg(lo, hi)

      let state = this._onsetState.get(id)
      if (!state) {
        state = { avg: level, cooldownUntil: 0 }
        this._onsetState.set(id, state)
      }

      let onset = false
      let onsetStrength = 0
      if (
        level > MIN_LEVEL &&
        level > state.avg * SPIKE_RATIO &&
        now >= state.cooldownUntil
      ) {
        onset = true
        onsetStrength = Math.min(1, (level - state.avg) / Math.max(state.avg, 0.05))
        state.cooldownUntil = now + RETRIGGER_MS

        const TEMPO_COOLDOWN_MS = 60
        if (now >= this._tempoCooldownUntil) {
          this._tempoOnsetTimes.push(now)
          this._tempoCooldownUntil = now + TEMPO_COOLDOWN_MS
        }
      }

      state.avg += (level - state.avg) * alpha
      readings[id] = { level, onset, onsetStrength }
    }

    return readings
  }

  /**
   * How rhythmically busy the track is *right now*, as a 0 (sparse/slow) ..
   * 1 (dense/fast) pace — derived from how many onsets have fired across
   * every band getVoiceReadings() has been checking over the last few
   * seconds. Meant to drive mark character (jagged/quick vs smooth/long)
   * automatically, rather than requiring a manually-set dial.
   */
  getTempoPace() {
    const now = performance.now()
    const WINDOW_MS = 4000
    this._tempoOnsetTimes = this._tempoOnsetTimes.filter((t) => now - t <= WINDOW_MS)
    const onsetsPerSec = this._tempoOnsetTimes.length / (WINDOW_MS / 1000)

    const MIN_RATE = 0.5 // onsets/sec that already feels "slow"
    const MAX_RATE = 4 // onsets/sec that already feels "fast"
    return Math.min(1, Math.max(0, (onsetsPerSec - MIN_RATE) / (MAX_RATE - MIN_RATE)))
  }
}
