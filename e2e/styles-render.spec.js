import { test, expect } from '@playwright/test'
import { loadAndPlay, canvasHasVisibleContent, inkedPixelFraction, collectErrors } from './helpers.js'

// One style per case rather than cycling through all of them in a single
// test: cycling within one test was exactly what produced a false "blank"
// alarm during manual testing earlier (the fixed-length test clip ran out
// partway through the later styles, well before any real bug). Isolating
// each style with its own fresh playback sidesteps that entirely.
const STYLES = [
  'harmonograph',
  'flowtrail',
  'chladni',
  'radialSpectrum',
  'attractor',
  'reactionDiffusion',
]

for (const style of STYLES) {
  test(`${style} renders visible content with no console errors`, async ({ page }) => {
    const errors = collectErrors(page)
    await page.goto('/')
    await loadAndPlay(page)
    await page.selectOption('select.select >> nth=0', style)
    await page.waitForTimeout(5000)

    expect(await canvasHasVisibleContent(page)).toBe(true)
    expect(errors).toEqual([])
  })
}

test('switching between styles clears the previous trace rather than mixing them', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.goto('/')
  await loadAndPlay(page)

  await page.selectOption('select.select >> nth=0', 'harmonograph')
  await page.waitForTimeout(3000) // let a dense, heavily-inked trace accumulate
  const inkedBefore = await inkedPixelFraction(page)
  expect(inkedBefore).toBeGreaterThan(0)

  // A style that's just started drawing has had far less time to ink the
  // canvas than a fully-accumulated one — if the switch failed to clear,
  // the old trace would still be fully present (at least as much ink as
  // before, likely more with new marks on top). Not asserting "exactly
  // blank": reactionDiffusion in particular starts contributing visible
  // content within its first couple of frames, so there's no reliable
  // wait-based window where nothing at all has been drawn yet.
  await page.selectOption('select.select >> nth=0', 'reactionDiffusion')
  await page.waitForTimeout(50)
  const inkedAfter = await inkedPixelFraction(page)
  expect(inkedAfter).toBeLessThan(inkedBefore * 0.2)

  expect(errors).toEqual([])
})
