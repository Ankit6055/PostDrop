// PostDrop as an app on a phone: it opens with what it showed last, also without a
// connection, and forgets that on signing out. And what only a finger, or a phone
// that closes pages, can get wrong. Against the running server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createUser, signIn } from '../../api/test/identity.mjs'

const url = 'http://localhost:5173/'
const b = await chromium.launch({ channel: 'chrome' })
const errors = []
async function phone(user, options = {}) {
  const context = await b.newContext({
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    isMobile: true,
    ...options,
  })
  context.setDefaultTimeout(8000)
  context.on('weberror', (e) => errors.push(e.error().message))
  await context.addCookies([{ ...signIn(user), url }])
  return context
}
const opened = (p, name) => p.getByRole('heading', { name, exact: true, level: 1 }).waitFor()
const channel = (p) => p.getByRole('button', { name: 'Options for Sample channel' })
const profile = (p) => p.getByRole('button', { name: / · Profile$/ })
const kept = (p) =>
  p.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('postdrop-last-')))
async function connect(p) {
  await p.goto(url + '#connections')
  await p.getByRole('button', { name: 'Connect youtube' }).tap()
  await p.getByRole('button', { name: 'Connect account' }).tap()
  await channel(p).waitFor()
}

async function app() {
  const context = await phone(createUser('First Person'))
  let p = await context.newPage()
  await connect(p)
  await p.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active))
  await p.close()

  // The next launch doesn't wait for the page.
  const asked = []
  context.on('request', (r) => r.serviceWorker() && asked.push(r.url()))
  p = await context.newPage()
  assert.ok((await p.goto(url + '#connections')).fromServiceWorker())
  await channel(p).waitFor()
  assert.ok(!asked.includes(url), 'Opening the app waited for the page')
  // Loading it again gets a new version, if there is one.
  await p.reload()
  await channel(p).waitFor()
  assert.ok(asked.includes(url), 'Loading it again got no new version')
  // Nor does it wait for the answers, which take the place of what was here last.
  let answer
  const held = new Promise((resolve) => (answer = resolve))
  await context.route('**/api/**', async (route) => {
    await held
    await route.continue().catch(() => {})
  })
  await p.reload()
  await channel(p).waitFor()
  answer()
  await context.unrouteAll({ behavior: 'ignoreErrors' })
  // None of what belongs to the creator goes into the files that are kept.
  const files = await p.evaluate(async () => {
    const all = []
    for (const name of await caches.keys())
      for (const { url } of await (await caches.open(name)).keys()) all.push(new URL(url).pathname)
    return all
  })
  assert.ok(files.includes('/') && files.length > 5)
  assert.deepEqual(files.filter((path) => path !== '/' && !/^\/(static\/|favicon)/.test(path)), [])
  await p.close()

  await context.setOffline(true)
  p = await context.newPage()
  await p.goto(url + '#connections')
  await channel(p).waitFor()
  // Views in files of their own are there too.
  const bar = p.getByRole('navigation', { name: 'Studio' })
  await bar.getByRole('link', { name: /^Calendar/ }).tap()
  await p.getByRole('button', { name: 'Week', exact: true }).waitFor()
  await bar.getByRole('link', { name: /^Analytics/ }).tap()
  await opened(p, 'Analytics')
  // There are no numbers from before, and it says why.
  await p.getByText(/^Can’t reach PostDrop/).first().waitFor({ timeout: 20000 })
  await context.setOffline(false)

  // Nothing of it is left after signing out, which is asked first.
  assert.ok((await kept(p)).includes('postdrop-last-accounts'))
  await profile(p).tap()
  await p.getByRole('button', { name: 'Sign out', exact: true }).tap()
  const question = p.getByRole('dialog', { name: 'Sign out' })
  await question.getByText(/what’s scheduled still goes out/).waitFor()
  assert.ok((await kept(p)).length)
  await question.getByRole('button', { name: 'Sign out' }).tap()
  await p.getByRole('heading', { name: /One upload/ }).waitFor()
  assert.deepEqual(await kept(p), [])
  await context.close()
}

// Someone else signs in, or the session is over, without signing out here.
async function others() {
  const context = await phone(createUser('First Person'), { serviceWorkers: 'block' })
  const p = await context.newPage()
  await connect(p)
  await p.waitForLoadState('networkidle')
  await context.addCookies([{ ...signIn(createUser('Second Person')), url }])
  await p.reload()
  await p.getByRole('button', { name: 'Second Person · Profile' }).waitFor()
  await p.getByRole('button', { name: 'Connect youtube' }).waitFor()
  assert.equal(await channel(p).count(), 0)
  assert.doesNotMatch(await p.evaluate(() => JSON.stringify(localStorage)), /First Person|Sample channel/)

  await context.clearCookies()
  await p.reload()
  await p.getByRole('heading', { name: 'Sign in to your studio' }).waitFor()
  assert.deepEqual(await kept(p), [])
  await context.close()
}

async function fingers() {
  const context = await phone(createUser('Third Person'), { serviceWorkers: 'block' })
  await context.addInitScript(() => {
    window.awake = 0
    const request = async () => {
      window.awake++
      const release = async () => {
        window.awake--
      }
      return { release }
    }
    Object.defineProperty(navigator, 'wakeLock', { value: { request } })
  })
  const p = await context.newPage()
  p.on('dialog', (dialog) => void dialog.accept())
  await connect(p)
  const at = () => p.evaluate(() => location.hash)
  const menu = p.locator('.profile-menu')
  await p.getByRole('link', { name: /^Create/ }).tap()
  await opened(p, 'Create')
  // Nothing here speaks of a mouse or a keyboard.
  await p.getByText('Choose an MP4 or MOV', { exact: true }).waitFor()
  assert.equal(await p.getByText('Drop an MP4').count(), 0)
  await profile(p).tap()
  assert.equal(await menu.locator('kbd').first().isVisible(), false)
  // A tap beside the menu only closes it. The next one presses what's there.
  const drafts = await p.getByRole('link', { name: /^Drafts/ }).boundingBox()
  const press = () => p.touchscreen.tap(drafts.x + drafts.width / 2, drafts.y + drafts.height / 2)
  await press()
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await at(), '#create')
  await press()
  await opened(p, 'Drafts')
  // Going back leaves no menu behind.
  await profile(p).tap()
  await menu.waitFor()
  await p.goBack()
  await opened(p, 'Create')
  await menu.waitFor({ state: 'hidden' })

  // A phone may close the page, or load it again, without asking.
  const title = p.getByLabel('Title')
  await title.fill('Not lost')
  await p.reload()
  await p.getByText('Your unsaved changes are back.').waitFor()
  assert.equal(await title.inputValue(), 'Not lost')
  await profile(p).tap()
  await menu.getByRole('link', { name: 'Home page' }).tap()
  await p.getByRole('heading', { name: /One upload/ }).waitFor()
  await p.goto(url)
  await p.getByText('Your unsaved changes are back.').waitFor()
  assert.equal(await title.inputValue(), 'Not lost')

  // The screen stays on during an upload, and no longer.
  let go
  const held = new Promise((resolve) => (go = resolve))
  await p.route('**/api/uploads/*/local/*', async (route) => {
    await held
    await route.continue()
  })
  assert.equal(await p.evaluate(() => window.awake), 0)
  const clip = {
    name: 'awake.mp4',
    mimeType: 'video/mp4',
    buffer: execFileSync(
      'ffmpeg',
      '-loglevel error -f lavfi -i color=c=blue:s=180x320:r=30 -t 4 -c:v libx264 -movflags frag_keyframe+empty_moov -f mp4 pipe:1'.split(
        ' ',
      ),
    ),
  }
  await p.locator('.composer input[accept^=video]').first().setInputFiles(clip)
  await p.waitForFunction(() => window.awake === 1)
  go()
  await p.getByText('Video uploaded.').waitFor({ timeout: 15000 })
  await p.waitForFunction(() => window.awake === 0)
  await p.evaluate(() => (location.hash = '#chat'))
  await p.getByLabel('Add video').setInputFiles(clip)
  await p.waitForFunction(() => window.awake === 1)
  await p.getByRole('button', { name: 'Remove video' }).waitFor({ timeout: 15000 })
  await p.waitForFunction(() => window.awake === 0)
  await context.close()
}

try {
  await Promise.all([app(), others(), fingers()])
  assert.deepEqual(errors, [])
  console.log('The app opens at once, also offline, and a phone loses nothing')
} finally {
  await b.close()
}
