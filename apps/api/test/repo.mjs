// The parts of the repository that only work when they agree with each other.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import * as fc from 'fast-check'
import { unstable_readConfig as readConfig } from 'wrangler'
import redirect from '../../www-redirect/index.mjs'
import { signed } from '../src/media/media.ts'

const root = join(import.meta.dirname, '../../..')
const read = (path) => readFileSync(join(root, path), 'utf8')

test('every test file is run by check.sh', () => {
  const { scripts } = JSON.parse(read('package.json'))
  const ran = new Set()
  // Some files are run by another one that imports them.
  const add = (path) => {
    if (ran.has(path)) return
    ran.add(path)
    for (const [, from] of read(path).matchAll(/(?:from|import) '(\.[^']+\.mjs)'/g))
      add(normalize(join(dirname(path), from)))
  }
  for (const [, group] of read('check.sh').matchAll(/\b(test:[a-z]+)\b/g)) {
    const command = scripts[group]
    assert.ok(command, 'package.json has no ' + group)
    const folder = command.match(/^cd (\S+)/)?.[1] ?? ''
    for (const [path] of command.matchAll(/\S+\.mjs/g)) add(normalize(join(folder, path)))
  }
  const all = ['apps/api/test', 'apps/web/test'].flatMap((folder) =>
    readdirSync(join(root, folder))
      .filter((f) => f.endsWith('.mjs'))
      .map((f) => join(folder, f)),
  )
  assert.deepEqual(all.filter((f) => !ran.has(f)), [], 'Add these to a script in package.json')
})
test('the Worker has what the code asks for', async () => {
  const config = readConfig({ config: join(root, 'wrangler.jsonc') })
  const [bucket] = config.r2_buckets
  const url = await signed(
    { R2_ACCOUNT_ID: 'x', R2_ACCESS_KEY_ID: 'x', R2_SECRET_ACCESS_KEY: 'x' },
    { id: 'video', size: 4, upload: 'up' },
  )
  // Links are signed for a bucket by its name, which has to be the bound one.
  assert.equal(new URL(url).pathname, `/${bucket.bucket_name}/video`)
  assert.deepEqual(
    [bucket.binding, config.d1_databases[0].binding, config.workflows[0].binding],
    ['MEDIA', 'DB', 'PUBLISH'],
  )
  assert.equal(config.d1_databases[0].migrations_dir, 'apps/api/migrations')
  assert.match(read('apps/api/src/index.ts'), new RegExp(`export \\{ ${config.workflows[0].class_name} \\}`))
  // Without these, scheduled posts wait forever and the API is a web page.
  assert.ok(config.triggers.crons.length)
  assert.deepEqual(config.assets.run_worker_first, ['/api/*'])
})
test('previews never touch the real data', () => {
  const config = readConfig({ config: join(root, 'wrangler.jsonc') })
  const migrated = readConfig({ config: join(root, 'wrangler.previews.jsonc') })
  const { d1_databases: [db], r2_buckets: [bucket], ratelimits: [limit], ...rest } = config.previews
  assert.notEqual(db.database_id, config.d1_databases[0].database_id)
  assert.notEqual(bucket.bucket_name, config.r2_buckets[0].bucket_name)
  assert.notEqual(limit.namespace_id, config.ratelimits[0].namespace_id)
  // A workflow or service listed here would be the live one.
  assert.deepEqual(Object.keys(rest), ['vars'])
  assert.equal(rest.vars.MODE, 'demo')
  assert.equal(migrated.d1_databases[0].database_id, db.database_id)
  assert.equal(migrated.d1_databases[0].migrations_dir, config.d1_databases[0].migrations_dir)
})
test('www leads to the same page on the main domain, and nowhere else', async () => {
  await fc.assert(
    fc.property(fc.webPath(), fc.webQueryParameters(), (path, query) => {
      const from = new URL(`https://www.postdrop.stream${path || '/'}?${query}`)
      const answer = redirect.fetch(new Request(from))
      const to = new URL(answer.headers.get('location'))
      assert.equal(answer.status, 308)
      assert.deepEqual(
        [to.origin, to.pathname, to.search],
        ['https://postdrop.stream', from.pathname, from.search],
      )
    }),
  )
  const { headers } = redirect.fetch(new Request('https://www.postdrop.stream//evil.example/x'))
  assert.equal(new URL(headers.get('location')).host, 'postdrop.stream')
})
