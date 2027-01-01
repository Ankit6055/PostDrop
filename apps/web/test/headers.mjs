// The page has one inline script, which the policy allows by its hash.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
const read = (path) =>
  readFileSync(new URL('../dist/' + path, import.meta.url), 'utf8')
const inline = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
assert.equal(inline.length, 1)
const hash =
  'sha256-' + createHash('sha256').update(inline[0][1]).digest('base64')
assert.ok(
  read('_headers').includes(`'${hash}'`),
  `The inline script in index.html changed. Put '${hash}' in public/_headers.`,
)

// The pages that are written whole. Each is its own page to a search engine,
// runs only the script above, and has every picture it names.
const map = read('sitemap.xml')
for (const path of ['changelog', 'guides/instagram-reel-300-mb-limit', 'privacy', 'terms']) {
  const html = read(path + '.html')
  const url = 'https://postdrop.stream/' + path
  assert.ok(html.includes(`<link rel="canonical" href="${url}" />`), path)
  assert.ok(map.includes(`<loc>${url}</loc>`), path)
  assert.equal(html.match(/<h1>/g).length, 1, path)
  assert.match(html, /<link rel="stylesheet"/, path)
  assert.ok(html.includes(inline[0][0]), path)
  assert.doesNotMatch(html, /type="module"|undefined/, path)
  for (const [, file] of html.matchAll(/(?:src|srcset|href)="\/([^"]+\.\w+)"/g))
    assert.ok(existsSync(new URL('../dist/' + file, import.meta.url)), file)
}
