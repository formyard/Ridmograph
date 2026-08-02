import { test, expect } from '@playwright/test'
import { collectErrors } from './helpers.js'

test('loads with no console errors and the core controls present', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('/')

  await expect(page.getByRole('button', { name: 'Mic' })).toBeVisible()
  await expect(page.getByText('File')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export PNG' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export SVG' })).toBeVisible()
  await expect(page.locator('select.select').first()).toBeVisible()

  expect(errors).toEqual([])
})

test('style dropdown lists every registered generator', async ({ page }) => {
  await page.goto('/')
  const styleSelect = page.locator('select.select').first()
  const optionTexts = await styleSelect.locator('option').allTextContents()
  expect(optionTexts).toEqual(
    expect.arrayContaining([
      'Harmonograph',
      'Flow Trail',
      'Chladni Field',
      'Radial Spectrum',
      'Strange Attractor',
      'Reaction-Diffusion',
    ]),
  )
})
