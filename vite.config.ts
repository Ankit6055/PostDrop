import { defineConfig } from 'vite'

export default defineConfig({
  root: 'apps/web',
  server: {
    // Same-origin in dev too: /api goes to the Worker (`wrangler dev`).
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
