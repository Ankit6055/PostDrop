// What happens to an open page when an update removes the files it names: it loads
// again by itself, once, and nobody loses work. Against the running server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createUser, signIn } from '../../api/test/identity.mjs'

const url = 'http://localhost:5173/'
const gone = { status: 404, contentType: 'text/plain', body: 'Not found' }
// What the server answered before, and what a browser may still have.
const wrong = { status: 200, contentType: 'text/html', body: '<!doctype html>' }
const b = await chromium.launch({ channel: 'chrome' })

// A tab that counts how often its page loads. Nothing may ask before it leaves.
async function tab(options = {}) {
  const context = await b.newContext({ serviceWorkers: 'block', viewport: { width: 1300, height: 900 } })
  context.setDefaultTimeout(8000)
  if (options.user) await context.addCookies([{ ...signIn(options.user), url }])
  const p = await context.newPage()
  const seen = { loads: 0, asked: 0 }
  p.on('request', (r) => {
    if (r.isNavigationRequest()) seen.loads++
  })
  p.on('dialog', (dialog) => {
    seen.asked++
    void dialog.accept()
  })
  // Long enough for a loop to show.
  const settled = async (loads) => {
    await p.waitForTimeout(500)
    assert.deepEqual(seen, { loads, asked: 0 })
  }
  const file = (name) => `**/static/${name}-*`
  // Gone for every request, since a browser may ask twice, until the page loads
  // again and names the new file. That is after the first load, unless told.
  const lose = (path, answer, loads = 1) =>
    p.route(path, (r) => (seen.loads > loads ? r.fallback() : r.fulfill(answer)))
  return { p, settled, file, lose, close: () => context.close() }
}

async function server() {
  const get = (path) => fetch(url + path)
  const home = await (await get('')).text()
  const [entry] = home.match(/static\/index-[^"]+\.js/)
  const real = await get(entry)
  assert.match(real.headers.get('content-type'), /javascript/)
  assert.match(real.headers.get('cache-control'), /immutable/)
  for (const path of ['static/index-old.js', 'assets/index-old.js', 'old.webp']) {
    const r = await get(path)
    assert.equal(r.status, 404, path)
    assert.equal(r.headers.get('cache-control'), 'no-store', path)
  }
  for (const path of ['sign-in', 'sign-up', 'home']) {
    const r = await get(path)
    assert.equal(r.status, 200, path)
    assert.equal(await r.text(), home, path)
    assert.match(r.headers.get('content-security-policy'), /script-src/, path)
    assert.match(r.headers.get('cache-control'), /must-revalidate/, path)
  }
  for (const path of ['nothing', 'changelog/nothing']) {
    const r = await get(path)
    assert.equal(r.status, 404, path)
    assert.match(await r.text(), /name="robots" content="noindex"[\s\S]*There’s no page here/, path)
    assert.match(r.headers.get('content-security-policy'), /script-src/, path)
  }
  // What crawlers and agents ask for first.
  const about = await get('llms.txt')
  assert.equal(about.headers.get('content-type'), 'text/plain; charset=utf-8')
  assert.match((await get('')).headers.get('link'), /<\/llms\.txt>; rel="describedby"/)
  assert.match(await (await get('robots.txt')).text(), /^Content-Signal: search=yes/m)
  // Only the copies at workers.dev stay out of search engines.
  assert.equal(about.headers.get('x-robots-tag'), null)
  // These are files of their own, which need no app.
  for (const path of ['changelog', 'guides/instagram-reel-300-mb-limit', 'privacy', 'terms']) {
    const r = await get(path)
    assert.equal(r.status, 200, path)
    assert.ok((await r.text()).includes(`rel="canonical" href="https://postdrop.stream/${path}"`), path)
    assert.match(r.headers.get('content-security-policy'), /script-src/, path)
    assert.match(r.headers.get('cache-control'), /must-revalidate/, path)
  }
}

// Each file that the home page or the studio needs.
async function once(name, ending, answer, user) {
  const { p, settled, lose, close } = await tab({ user })
  await lose(`**/static/${name}-*.${ending}`, answer)
  await p.goto(url)
  // A creator who hasn't been here before sees the home page for a moment.
  await p.locator((user ? '[data-studio] ' : '') + 'main h1').first().waitFor()
  await settled(2)
  assert.equal(await p.getByText('PostDrop didn’t load').isVisible(), false)
  await close()
}

// A file that stays away gets a message, and pressing its button helps later.
async function forever(name, message, retry) {
  const { p, settled, close } = await tab()
  const all = `**/static/${name}-*.js`
  await p.route(all, (r) => r.fulfill(gone))
  await p.goto(url)
  await p.getByText(message).waitFor()
  await settled(2)
  await p.unroute(all)
  await retry(p).click()
  await p.getByRole('link', { name: 'Sign in' }).first().waitFor()
  await settled(3)
  await close()
}

const addBlocked = (p) =>
  p.evaluate(
    () =>
      new Promise((resolve) => {
        const script = document.createElement('script')
        script.src = 'https://extension.example/x.js'
        script.onerror = resolve
        document.head.append(script)
      }),
  )
// The same while the page is still loading.
async function extension() {
  const { p, settled, close } = await tab()
  let go
  const held = new Promise((resolve) => (go = resolve))
  await p.route('**/static/index-*.js', async (route) => {
    await held
    await route.continue()
  })
  await p.goto(url, { waitUntil: 'commit' })
  await p.locator('#app').waitFor({ state: 'attached' })
  await addBlocked(p)
  go()
  await p.getByRole('link', { name: 'Sign in' }).first().waitFor()
  await settled(1)
  await close()
}

const view = (p, name) =>
  p
    .getByRole('navigation', { name: 'Studio' })
    .getByRole('link', { name: new RegExp('^' + name) })
const opened = (p, name) => p.getByRole('heading', { name, exact: true, level: 1 }).waitFor()

async function work() {
  const { p, settled, file, lose, close } = await tab({ user: createUser() })
  // The page gets these early, once it has nothing else to do.
  await lose(file('calendar'), gone)
  await lose(file('analytics'), wrong, 2)
  await p.goto(url + '#connections')
  await p.getByRole('button', { name: 'Connect youtube' }).click()
  await p.getByRole('button', { name: 'Connect account' }).click()
  await p.getByRole('button', { name: 'Options for Sample channel' }).waitFor()
  await view(p, 'Create').click()
  await p.getByLabel('Title').fill('Not lost')
  // A browser extension adds a script that isn't allowed here.
  await addBlocked(p)
  await settled(1)
  await view(p, 'Calendar').click()
  await p.getByText('Your unsaved changes are back.').waitFor()
  await p.getByRole('button', { name: 'Week', exact: true }).waitFor()
  await settled(2)
  await view(p, 'Create').click()
  assert.equal(await p.getByLabel('Title').inputValue(), 'Not lost')

  // An upload goes on, and then the page opens.
  await p.evaluate(() => sessionStorage.removeItem('postdrop-renewed'))
  let go
  const held = new Promise((resolve) => (go = resolve))
  await p.route('**/api/uploads/*/local/*', async (route) => {
    await held
    await route.continue()
  })
  await p.locator('.prompt input[type=file]').setInputFiles({
    name: 'kept.mp4',
    mimeType: 'video/mp4',
    buffer: execFileSync(
      'ffmpeg',
      '-loglevel error -f lavfi -i color=c=blue:s=180x320:r=30 -t 4 -c:v libx264 -movflags frag_keyframe+empty_moov -f mp4 pipe:1'.split(
        ' ',
      ),
    ),
  })
  await p.waitForRequest('**/api/uploads/*/local/*')
  await view(p, 'Analytics').click()
  await p.getByText('This page opens when your upload or post is done.').waitFor()
  await opened(p, 'Analytics')
  await settled(2)
  go()
  await p.getByText('Your unsaved changes are back.').waitFor({ timeout: 15000 })
  await opened(p, 'Analytics')
  await settled(3)
  await view(p, 'Create').click()
  assert.equal(await p.getByLabel('Title').inputValue(), 'Not lost')
  await p.locator('.publishing').waitFor()
  await close()
}

// Without a connection, everything that is open stays.
async function offline() {
  const { p, settled, file, close } = await tab({ user: createUser() })
  // The page also asks for it early, when it has nothing else to do.
  await p.route(file('calendar'), (r) => r.abort())
  await p.goto(url)
  await opened(p, 'Create')
  await p.route(url, (r) => r.abort())
  await view(p, 'Calendar').click()
  const failed = p.getByText('This page didn’t load.')
  await failed.waitFor()
  await p.getByRole('button', { name: 'Try again' }).click()
  await settled(1)
  await view(p, 'Drafts').click()
  await opened(p, 'Drafts')
  await view(p, 'Calendar').click()
  await failed.waitFor()
  await p.unroute(url)
  await p.unroute(file('calendar'))
  await p.getByRole('button', { name: 'Try again' }).click()
  await p.getByRole('button', { name: 'Week', exact: true }).waitFor()
  await settled(2)
  await close()
}

try {
  await Promise.all([
    server(),
    once('index', 'js', gone),
    once('index', 'js', wrong),
    once('index', 'css', gone),
    once('landing', 'js', gone),
    once('studio', 'js', gone, createUser()),
    once('studio', 'css', gone, createUser()),
    forever('index', 'PostDrop didn’t load.', (p) => p.getByRole('link', { name: 'try again' })),
    forever('landing', 'Can’t reach PostDrop', (p) => p.getByRole('button', { name: 'Try again' })),
    extension(),
    work(),
    offline(),
  ])
  console.log('An update loads open pages again, once, and keeps the work in them')
} finally {
  await b.close()
}
