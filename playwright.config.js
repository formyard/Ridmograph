import { defineConfig, devices } from '@playwright/test'

// e2e/ is entirely separate from Vitest's unit tests (src/**/*.test.js) —
// this suite needs a real browser and a running dev server rather than
// Vitest's node environment, since it's exercising actual canvas
// rendering, not just pure logic.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5183/Ridmograph/',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Vite's dev server also serves under /Ridmograph/ (see vite.config.js's
  // `base`, set for the GitHub Pages deployment) — port 5183 to stay out
  // of the way of a `npm run dev` already running on the default port
  // during manual testing.
  webServer: {
    command: 'npm run dev -- --port 5183',
    url: 'http://localhost:5183/Ridmograph/',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
})
