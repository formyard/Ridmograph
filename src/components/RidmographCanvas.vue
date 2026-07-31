<template>
  <div class="canvas-wrap" ref="wrapRef"></div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import p5 from 'p5'
import { Harmonograph } from '../harmonograph/Harmonograph'

const props = defineProps({
  analyzer: { type: Object, required: true },
  isActive: { type: Boolean, default: false },
})

const wrapRef = ref(null)
let p5Instance = null
let harmonograph = null

function exportPNG(filename = 'ridmograph') {
  if (p5Instance) p5Instance.saveCanvas(filename, 'png')
}

function reset() {
  harmonograph?.reset()
  if (p5Instance) {
    p5Instance.background('#f1eee6')
  }
}

defineExpose({
  exportPNG,
  reset,
  getPoints: () => harmonograph?.points ?? [],
  getSize: () => ({ width: p5Instance?.width ?? 0, height: p5Instance?.height ?? 0 }),
})

onMounted(() => {
  const sketch = (p) => {
    p.setup = () => {
      const w = wrapRef.value.clientWidth
      const h = wrapRef.value.clientHeight
      p.createCanvas(w, h)
      p.background('#f1eee6')
      harmonograph = new Harmonograph({ width: w, height: h })
    }

    p.draw = () => {
      if (!props.isActive || !harmonograph) return

      const bands = props.analyzer.getBands()
      const cx = p.width / 2
      const cy = p.height / 2
      const prev = harmonograph.points[harmonograph.points.length - 1]
      const point = harmonograph.step(bands)

      p.stroke(53, 26, 26, 60 + bands.rms * 160)
      p.strokeWeight(0.6 + bands.rms * 1.4)
      if (prev) {
        p.line(prev.x + cx, prev.y + cy, point.x + cx, point.y + cy)
      }
    }

    p.windowResized = () => {
      if (!wrapRef.value) return
      const w = wrapRef.value.clientWidth
      const h = wrapRef.value.clientHeight
      p.resizeCanvas(w, h)
    }
  }

  p5Instance = new p5(sketch, wrapRef.value)
})

onBeforeUnmount(() => {
  if (p5Instance) p5Instance.remove()
})
</script>

<style scoped>
.canvas-wrap {
  width: 100%;
  height: 100%;
}
</style>
