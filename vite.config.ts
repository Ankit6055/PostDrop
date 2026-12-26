import { defineConfig } from 'vite'

export default defineConfig({
  root: 'apps/web',
  // The operator's details may come from .env next to .dev.vars.
  envDir: '../..',
  server: {
    // Same-origin in dev too: /api goes to the Worker (`wrangler dev`).
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
