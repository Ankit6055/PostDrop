// The page has one inline script, which the policy allows by its hash.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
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
