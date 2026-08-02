import { test, expect } from '@playwright/test'
import { loadAndPlay, collectErrors } from './helpers.js'

test('Export PNG triggers a download with no console errors', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('/')
  await loadAndPlay(page)
  await page.waitForTimeout(1500)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export PNG' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.png$/)
  expect(errors).toEqual([])
})

test('Export SVG triggers a download containing well-formed SVG with no console errors', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.goto('/')
  await loadAndPlay(page)
  await page.waitForTimeout(1500)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export SVG' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.svg$/)

  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const svgText = Buffer.concat(chunks).toString('utf-8')
  expect(svgText).toContain('<svg')
  expect(svgText).toContain('</svg>')

  expect(errors).toEqual([])
})

// reactionDiffusion has no vector points to export (see
// RidmographCanvas.vue's getLayers() comment) — SVG export should
// degrade gracefully to a background-only document, not throw.
test('Export SVG on reactionDiffusion style produces a background-only SVG without erroring', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.goto('/')
  await loadAndPlay(page)
  await page.selectOption('select.select >> nth=0', 'reactionDiffusion')
  await page.waitForTimeout(1500)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export SVG' }).click(),
  ])
  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const svgText = Buffer.concat(chunks).toString('utf-8')
  expect(svgText).not.toContain('<path')

  expect(errors).toEqual([])
})
