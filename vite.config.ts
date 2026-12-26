import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Cloudflare names the branch it builds. Only previews get the made-up data.
const branch = process.env.WORKERS_CI_BRANCH

export default defineConfig({
  root: 'apps/web',
  // The operator's details may come from .env next to .dev.vars.
  envDir: '../..',
  plugins: [tailwindcss()],
  define: {
    'import.meta.env.PREVIEW': JSON.stringify(!!branch && branch !== 'main'),
  },
  server: {
    // Same-origin in dev too: /api goes to the Worker (`wrangler dev`).
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
