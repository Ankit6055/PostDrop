import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'
import { offlineApp } from './apps/web/offline'
import { staticPages } from './apps/web/pages'

const require = createRequire(import.meta.url)

// Cloudflare names the branch it builds. Only previews get the made-up data.
const branch = process.env.WORKERS_CI_BRANCH

const usedUiSlots = /^(popover|tooltip|calendar|listbox|select|menu|visually-hidden)(-|$)/
const slotPattern = /data-slot="([^"]+)"/g

function pruneCssBlocks(css: string): string {
  let out = ''
  let i = 0
  const len = css.length
  const skipWsAndComments = () => {
    while (i < len) {
      if (css[i] === '/' && css[i + 1] === '*') {
        const end = css.indexOf('*/', i + 2)
        i = end < 0 ? len : end + 2
      } else if (/\s/.test(css[i])) {
        i++
      } else {
        break
      }
    }
  }
  const readBlock = (): string => {
    let depth = 0
    const start = i
    while (i < len) {
      const ch = css[i]
      if (ch === '/' && css[i + 1] === '*') {
        const end = css.indexOf('*/', i + 2)
        i = end < 0 ? len : end + 2
        continue
      }
      if (ch === '"' || ch === "'") {
        i++
        while (i < len && css[i] !== ch) {
          if (css[i] === '\\') i++
          i++
        }
        i++
        continue
      }
      if (ch === '{') depth++
      else if (ch === '}') {
        depth--
        if (depth === 0) {
          i++
          return css.slice(start + 1, i - 1)
        }
      }
      i++
    }
    return css.slice(start + 1)
  }
  while (i < len) {
    skipWsAndComments()
    if (i >= len) break
    const preludeStart = i
    while (i < len && css[i] !== '{' && css[i] !== ';') {
      if (css[i] === '/' && css[i + 1] === '*') {
        const end = css.indexOf('*/', i + 2)
        i = end < 0 ? len : end + 2
      } else if (css[i] === '"' || css[i] === "'") {
        const q = css[i++]
        while (i < len && css[i] !== q) {
          if (css[i] === '\\') i++
          i++
        }
        i++
      } else {
        i++
      }
    }
    const prelude = css.slice(preludeStart, i).trim()
    if (css[i] === ';') {
      i++
      out += prelude + ';\n'
      continue
    }
    if (i >= len) break
    const body = readBlock()
    if (/^@(layer|media|supports|container)\b/.test(prelude)) {
      const inner = pruneCssBlocks(body)
      if (inner.trim()) out += `${prelude}{\n${inner}\n}\n`
      continue
    }
    if (prelude.startsWith('@')) {
      out += `${prelude}{${body}}\n`
      continue
    }
    const slots = [...prelude.matchAll(slotPattern)].map((m) => m[1])
    if (
      !slots.length ||
      prelude.includes('[data-slot]') ||
      slots.some((s) => usedUiSlots.test(s))
    )
      out += `${prelude}{${body}}\n`
  }
  return out
}

// Keep only the @ui-sdk/core/web.css rules for components PostDrop imports.
function pruneUiSdkCss(): Plugin {
  return {
    name: 'prune-ui-sdk-css',
    enforce: 'pre',
    transform(_code, id) {
      const cleanId = id.split('?')[0].replaceAll('\\', '/')
      if (!cleanId.endsWith('/studio/ui-sdk.css')) return null
      const webCss = readFileSync(require.resolve('@ui-sdk/core/web.css'), 'utf8')
      return {
        code: `@layer components {\n${pruneCssBlocks(webCss)}\n}\n`,
        map: null,
      }
    },
  }
}

export default defineConfig({
  root: 'apps/web',
  // The operator's details may come from .env next to .dev.vars.
  envDir: '../..',
  plugins: [pruneUiSdkCss(), tailwindcss(), staticPages(), offlineApp()],
  // Not the usual /assets/, where some browsers still keep a page as a script.
  build: { assetsDir: 'static' },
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
