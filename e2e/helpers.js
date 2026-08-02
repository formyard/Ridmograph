import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const TEST_AUDIO = path.join(__dirname, 'fixtures', 'test-audio.m4a')

/** Loads the fixture audio file and presses Play. */
export async function loadAndPlay(page) {
  await page.locator('input[type=file]').setInputFiles(TEST_AUDIO)
  await page.getByRole('button', { name: 'Play' }).click()
}

/**
 * Fraction (0..1) of sampled pixels that differ meaningfully from the
 * canvas's own top-left corner pixel (used as the background reference,
 * rather than a color passed in, since it's always unpainted-on in every
 * style tested here). Samples a stride of pixels rather than every one
 * for speed. `>> nth=0` specifically targets the main canvas —
 * reactionDiffusion adds its own offscreen (display:none) buffer canvas
 * via p.createGraphics(), so `.stage canvas` alone can match more than
 * one element once that style has been used.
 */
export async function inkedPixelFraction(page) {
  return page.evaluate(() => {
    const canvas = document.querySelectorAll('.stage canvas')[0]
    if (!canvas) return 0
    const ctx = canvas.getContext('2d')
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const bg = [data[0], data[1], data[2]]
    let sampled = 0
    let inked = 0
    for (let i = 0; i < data.length; i += 4 * 37) {
      sampled++
      const diff = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2])
      if (diff > 10) inked++
    }
    return sampled ? inked / sampled : 0
  })
}

/** True if the main canvas has any pixel variance at all — see inkedPixelFraction. */
export async function canvasHasVisibleContent(page) {
  return (await inkedPixelFraction(page)) > 0
}

/** Collects console errors/pageerrors for a page into an array you can assert on. */
export function collectErrors(page) {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return errors
}
