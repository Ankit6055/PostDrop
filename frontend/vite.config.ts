import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    // Same-origin in dev too: /api goes to the backend (`pnpm dev` in ../backend).
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
