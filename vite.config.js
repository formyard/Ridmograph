import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// GitHub Pages serves this at formyard.github.io/Ridmograph/ (a project
// subpath, not a root user/org site) — without `base` set, the build's
// asset references resolve to the domain root and 404.
export default defineConfig({
  base: '/Ridmograph/',
  plugins: [vue()],
  test: {
    // Unit tests only (src/**/*.test.js) — e2e/ has its own Playwright
    // config and runner, kept entirely separate since it needs a real
    // browser + dev server rather than Vitest's jsdom/node environment.
    include: ['src/**/*.test.js'],
    environment: 'node',
  },
})
