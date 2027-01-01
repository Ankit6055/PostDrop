// Writes sw.js, which keeps the files of the studio in the browser. See there.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

// The home page and signing in need a connection anyway.
const left = ['landing', 'sign-in', 'worst']
// Other alphabets are only loaded when a name needs them.
const fonts = /-latin-wght-.*\.woff2$/

export function offlineApp(): Plugin {
  return {
    name: 'offline-app',
    apply: 'build',
    writeBundle({ dir }, bundle) {
      const files = new Set<string>()
      const add = (file: string) => {
        const item = bundle[file]
        if (!item || files.has(file)) return
        if (item.type === 'asset') return void files.add(file)
        if (left.includes(item.name)) return
        files.add(file)
        for (const css of item.viteMetadata?.importedCss ?? []) add(css)
        for (const next of [...item.imports, ...item.dynamicImports]) add(next)
      }
      // The entry comes first, which sw.js looks for in the page.
      for (const item of Object.values(bundle))
        if (item.type === 'chunk' && item.isEntry) add(item.fileName)
      for (const file of Object.keys(bundle)) if (fonts.test(file)) add(file)
      const names = [...files].map((file) => '/' + file)
      for (const part of ['studio', 'calendar', 'analytics'])
        if (!names.some((name) => name.includes(`/${part}-`)))
          this.error(`sw.js would miss the ${part}`)
      names.push('/favicon.svg')
      const code = readFileSync(join(import.meta.dirname, 'sw.js'), 'utf8')
      const version = createHash('sha256')
        .update(code + names + readFileSync(join(dir!, 'index.html'), 'utf8'))
        .digest('hex')
        .slice(0, 12)
      writeFileSync(
        join(dir!, 'sw.js'),
        code
          .replace('__VERSION__', version)
          .replace('__FILES__', JSON.stringify(names, null, 2)),
      )
    },
  }
}
