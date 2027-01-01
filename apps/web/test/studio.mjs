import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createUser, signIn } from '../../api/test/identity.mjs'
import { dropdown, pick, posting } from './pick.mjs'
import { checkHighlight } from './highlight.mjs'
import { checkPlaces } from './places.mjs'
const buffer = execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=c=blue:s=180x320:r=30',
  '-t',
  '4',
  '-c:v',
  'libx264',
  '-movflags',
  'frag_keyframe+empty_moov',
  '-f',
  'mp4',
  'pipe:1',
])
import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'chrome' })
const p = await (
  await b.newContext({ serviceWorkers: 'block', viewport: { width: 1200, height: 930 } })
).newPage()
p.setDefaultTimeout(6000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (/Content Security Policy/.test(m.text())) errors.push(m.text())
})
// Signing out leads home, where signing in again is one step away.
const home = (page = p) =>
  page.getByRole('heading', { name: /One upload/ }).waitFor()
const signInAgain = async () => {
  await home()
  assert.equal(new URL(p.url()).pathname, '/')
  await p.getByRole('link', { name: 'Sign in', exact: true }).click()
  await heading('Sign in to your studio')
}
// Coming back to a tab makes it check for news.
const show = (hidden = false) =>
  p.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
const click = async (name) =>
  p.getByRole('button', { name, exact: true }).click()
// Each connected account has a menu.
const option = async (account, name) => {
  await click('Options for ' + account)
  await p.getByRole('menuitem', { name, exact: true }).click()
}
// Sidebar links also name their badge, as in "Drafts, 1 saved".
const visit = async (view) => {
  const follow = (nav, view) =>
    p
      .getByRole('navigation', { name: nav })
      .getByRole('link', { name: new RegExp('^' + view + '(,|$)') })
      .click()
  // On phones, the lists of posts sit together under Calendar.
  if (p.viewportSize().width <= 740 && ['Scheduled', 'History'].includes(view)) {
    await follow('Studio', 'Calendar')
    await follow('Calendar and lists', view)
  } else await follow('Studio', view)
  await p.waitForFunction((v) => document.title === v + ' • PostDrop', view)
}
// The profile button at the foot of the sidebar opens a menu.
const profile = () => p.getByRole('button', { name: 'Test Studio · Profile' })
const fromProfile = async (name) => {
  await profile().click()
  await p
    .locator('.profile-menu')
    .getByText(name, { exact: true })
    .click()
}
// The page notices a new width a moment after it's resized.
const resize = async (size) => {
  await p.setViewportSize(size)
  await p.evaluate(async () => {
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
  })
}
const overflow = () =>
  p.evaluate(() => document.body.scrollWidth - innerWidth)
const heading = (name) =>
  p.getByRole('heading', { name, exact: true, level: 1 }).waitFor()
// Stand in for Google: its redirect back leaves a session cookie.
const user = createUser('Test Studio')
async function google() {
  await p.route('**/api/auth/sign-in/social', async (route) => {
    assert.equal(route.request().postDataJSON().provider, 'google')
    const url = 'http://localhost:5173/'
    await p.context().addCookies([{ ...signIn(user), url }])
    await route.fulfill({ json: { url, redirect: true } })
  })
  await click('Continue with Google')
}
async function heroLayout() {
  await p.evaluate(() => document.fonts.ready)
  return p.locator('.pitch h1, .pitch .actions, .film, .camera, .desk').evaluateAll(
    (elements) => elements.map((el) => el.getBoundingClientRect().toJSON()),
  )
}

async function checkHero() {
  await p.locator('.camera').evaluate((image) => image.decode())
  for (const width of [320, 375, 430, 560, 561, 760, 761, 940, 1024]) {
    await p.setViewportSize({ width, height: width > 940 ? 1200 : 800 })
    const fits = await p.evaluate(async () => {
      const box = (selector) =>
        document.querySelector(selector).getBoundingClientRect()
      const base = getComputedStyle(document.querySelector('.artwork'), '::after')
      const feet = new Image()
      feet.src = base.backgroundImage.match(/^url\("(.+)"\)$/)[1]
      await feet.decode()
      const camera = box('.camera')
      const artwork = box('.artwork')
      const inside = [...document.querySelectorAll('.pitch h1 *, .posts > *')]
        .map((el) => el.getBoundingClientRect())
        .every(({ left, right }) => left >= 0 && right <= innerWidth)
      const posts = [...document.querySelectorAll('.posts > *')]
      return (
        inside &&
        posts.length === 2 &&
        posts.every(
          (post) => post.getBoundingClientRect().top > box('.actions').bottom,
        ) &&
        camera.left >= 0 &&
        camera.right <= innerWidth &&
        camera.top >= box('.pitch').bottom &&
        camera.bottom < artwork.bottom &&
        artwork.bottom < box('.cover').bottom &&
        document.body.scrollWidth === innerWidth
      )
    })
    assert.ok(
      fits,
      'The headline, posts and camera must fit inside the hero at ' + width + 'px',
    )
  }
}
// The whole scene is in view on any screen that lies on its side, however large.
async function checkScene() {
  const sizes = [[1280, 640], [1280, 720], [1440, 790], [1440, 900], [1920, 950], [2560, 1300], [3440, 1300], [3840, 2000]]
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    const { bottom, h1, actions, camera } = await p.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON()
      return {
        bottom: box('.artwork').bottom,
        h1: box('.pitch h1 span'),
        actions: box('.pitch .actions'),
        camera: box('.camera'),
      }
    })
    const size = width + '×' + height
    assert.ok(bottom <= height, 'The scene is cut off at ' + size)
    // Text and pictures grow together, and the pictures stay clear of the text.
    const part = h1.height / camera.height
    assert.ok(part > 0.2 && part < 0.3, `The headline is ${part} of the camera at ${size}`)
    assert.ok(actions.bottom < height * 0.68, 'The buttons are too low at ' + size)
  }
  // A phone on its side has room for the headline and the buttons.
  for (const [width, height] of [[667, 340], [844, 340], [932, 380]]) {
    await p.setViewportSize({ width, height })
    const { y, height: tall } = await p.locator('.pitch .actions').boundingBox()
    assert.ok(y + tall <= height, `The buttons are out of view at ${width}×${height}`)
  }
}
// The home page doesn't wait for the session check, and a phone gets one small
// camera: index.html asks for it early, and the page then uses the same file.
async function checkFirstVisit() {
  const context = await b.newContext({
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  })
  const page = await context.newPage()
  const cameras = []
  page.on('request', (r) => {
    if (r.url().includes('/camera')) cameras.push(new URL(r.url()).pathname)
  })
  let answer
  const asked = new Promise((resolve) => {
    answer = resolve
  })
  await page.route('**/api/auth/get-session', async (route) => {
    await asked
    await route.continue()
  })
  await page.goto('http://localhost:5173')
  await home(page)
  await page.locator('.camera').evaluate((image) => image.decode())
  assert.deepEqual(cameras, ['/camera-800.webp'])
  // Someone with a session still gets the studio, which needs no camera.
  const url = 'http://localhost:5173/'
  await context.addCookies([{ ...signIn(createUser()), url }])
  answer()
  await page.locator('[data-studio] .studio').waitFor()
  assert.equal(await page.locator('.landing').count(), 0)
  await page.reload()
  await page.locator('[data-studio] .studio').waitFor()
  assert.equal(cameras.length, 1)
  await context.close()
}
// Themes may only change colors: every visible box must stay where it was.
const shortcut =
  process.platform === 'darwin' ? 'Shift+Meta+KeyL' : 'Control+Shift+KeyL'
const checkThemes = async () => {
  const size = p.viewportSize()
  for (const width of [1200, 768, 375]) {
    await resize({ width, height: 800 })
    const boxes = () =>
      p.evaluate(() =>
        // The light over a line that's loading never stands still.
        [...document.querySelectorAll('.studio *:not(.bone > *)')].map(
          (el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            const { borderWidth, borderRadius } = getComputedStyle(el)
            return [
              el.tagName + '.' + el.getAttribute('class'),
              [x, y, width, height].map(Math.round).join(),
              borderWidth,
              borderRadius,
            ].join(' ')
          },
        ),
      )
    const before = await boxes()
    await p.keyboard.press(shortcut)
    assert.deepEqual(await boxes(), before, 'Themes differ at ' + width + 'px')
    await p.keyboard.press(shortcut)
  }
  await resize(size)
}
const checkProfile = async () => {
  const menu = p.locator('.profile-menu')
  const scheme = () => p.evaluate(() => document.documentElement.dataset.theme)
  const shot = (name) =>
    process.env.SCREENSHOT_PROFILE &&
    p.screenshot({ path: process.env.SCREENSHOT_PROFILE + name + '.png' })
  // It sits at the bottom, and its menu opens inside the window at any width.
  for (const width of [1200, 800, 375]) {
    await resize({ width, height: 800 })
    const button = await profile().boundingBox()
    if (width > 740) assert.ok(button.y + button.height > 780)
    await profile().click()
    const box = await menu.boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= width)
    assert.ok(box.y >= 0 && box.y + box.height <= 800)
    assert.ok(
      width > 740
        ? box.y + box.height <= button.y
        : box.y >= button.y + button.height,
    )
    assert.equal(await overflow(), 0)
    await shot(width)
    // The themes open beside the menu, or over it on a phone.
    await click('Theme')
    const themes = await p.locator('.theme-menu').boundingBox()
    assert.ok(themes.x >= 0 && themes.x + themes.width <= width)
    assert.ok(themes.y >= 0 && themes.y + themes.height <= 800)
    assert.equal(themes.x >= box.x + box.width - 6, width > 740)
    await shot('themes-' + width)
    // Escape closes them first, then the menu.
    await p.keyboard.press('Escape')
    await p.locator('.theme-menu').waitFor({ state: 'hidden' })
    assert.ok(await menu.isVisible())
    await p.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
  }
  await resize({ width: 1200, height: 930 })
  await profile().click()
  await click('Theme')
  await click('Light')
  assert.equal(await scheme(), 'light')
  await p.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished)),
  )
  await shot('light')
  // System follows the device, also while the page is open and after a reload.
  await click('System')
  await p.emulateMedia({ colorScheme: 'dark' })
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await p.emulateMedia({ colorScheme: 'light' })
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  await p.reload()
  assert.equal(await scheme(), 'light')
  await profile().click()
  await click('Theme')
  assert.equal(
    await p
      .getByRole('button', { name: 'System', exact: true })
      .getAttribute('aria-pressed'),
    'true',
  )
  await click('Dark')
  assert.equal(await scheme(), 'dark')
  assert.equal(await menu.getByText(/@example.org/).count(), 1)
  await click('Hide email')
  assert.equal(await p.locator('.sidebar').getByText(/@example.org/).count(), 0)
  await p.keyboard.press('Escape')
  const photo = p.locator('.profile .avatar img')
  const input = p.getByLabel('Profile photo')
  await input.setInputFiles({
    name: 'broken.png',
    mimeType: 'image/png',
    buffer: Buffer.from('no photo'),
  })
  await p.getByText(/That photo can’t be opened/).waitFor()
  await profile().click()
  const [chooser] = await Promise.all([
    p.waitForEvent('filechooser'),
    click('Add photo'),
  ])
  await chooser.setFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: await p.screenshot(),
  })
  await photo.waitFor()
  // The preview shows it too, by the name and in the tab bar.
  const faces = p.locator('.phone img')
  assert.equal(await faces.count(), 2)
  // The photo and the hidden email both survive a reload.
  await p.reload()
  await photo.waitFor()
  await profile().click()
  await shot('photo')
  assert.equal(await menu.getByText(/@example.org/).count(), 0)
  await click('Hide email')
  // Nothing is removed until it's confirmed.
  await click('Remove photo')
  const removal = p.getByRole('dialog', { name: 'Remove photo' })
  await removal.waitFor()
  await shot('remove-photo')
  // Buttons answer the pointer with their color alone.
  for (const name of ['Keep photo', 'Remove photo']) {
    const choice = removal.getByRole('button', { name })
    const look = () =>
      choice.evaluate(async (el) => {
        await Promise.all(el.getAnimations().map((a) => a.finished))
        const { x, y } = el.getBoundingClientRect()
        const { backgroundColor, backgroundImage, boxShadow } =
          getComputedStyle(el)
        return { place: [x, y, boxShadow], fill: backgroundColor + backgroundImage }
      })
    await removal.getByRole('heading').hover()
    const before = await look()
    await choice.hover()
    const after = await look()
    assert.deepEqual(after.place, before.place, name + ' moves')
    assert.notEqual(after.fill, before.fill, name + ' ignores the pointer')
  }
  await click('Keep photo')
  await removal.waitFor({ state: 'hidden' })
  assert.equal(await photo.count(), 1)
  await profile().click()
  await click('Remove photo')
  await removal.getByRole('button', { name: 'Remove photo' }).click()
  await photo.waitFor({ state: 'detached' })
  assert.equal(await faces.count(), 0)
  await p.reload()
  await profile().waitFor()
  assert.equal(await photo.count(), 0)
  await fromProfile('Home page')
  await home()
  assert.equal(await p.getByRole('link', { name: 'Sign in' }).count(), 0)
  await p.getByRole('link', { name: 'Open studio' }).click()
  await heading('Create')
}
// Content fills the panel or sits in its middle, in line with the header.
const checkGutters = async () => {
  const size = p.viewportSize()
  for (const view of ['Create', 'Calendar', 'Scheduled', 'Drafts', 'History', 'Analytics', 'Accounts', 'Your account']) {
    if (view === 'Your account') await fromProfile(view)
    else await visit(view)
    await p.locator('.view > section:not([hidden]) > :not(.head)').first().waitFor()
    for (const width of [2560, 1920, 1512, 1280, 961, 800, 741, 740, 375, 320]) {
      await resize({ width, height: 900 })
      const { panel, title, items } = await p.evaluate(() => {
        const section = document.querySelector('.view > section:not([hidden])')
        const box = (el) => el.getBoundingClientRect().toJSON()
        const view = document.querySelector('.view')
        const { left } = box(view)
        return {
          panel: { left: left + view.clientLeft, right: left + view.clientLeft + view.clientWidth },
          title: box(section.querySelector('h1')),
          items: [...section.children]
            .filter((el) => !el.matches('.head, dialog') && el.offsetWidth)
            .map(box),
        }
      })
      const where = view + ' at ' + width + 'px'
      assert.ok(items.length, where)
      const left = Math.min(...items.map((x) => x.left)) - panel.left
      const right = panel.right - Math.max(...items.map((x) => x.right))
      assert.ok(Math.abs(left - right) <= 1, `${where}: ${left} left, ${right} right`)
      if (width <= 1512) assert.ok(left <= 24.5, `${where} leaves ${left}px empty`)
      assert.ok(Math.abs(title.left - panel.left - left) <= 1, where + ': title')
      assert.equal(await overflow(), 0, where)
      if (process.env.SCREENSHOT_GUTTERS && [1512, 1920, 2560].includes(width))
        await p.screenshot({ path: `${process.env.SCREENSHOT_GUTTERS}${view}-${width}.png` })
    }
    await resize(size)
  }
  await visit('Create')
}
// A still from the video or an image of one's own, chosen on the phone.
const checkCovers = async () => {
  const chip = p.locator('.phone .cover-button')
  const picker = p.locator('dialog.cover-picker')
  const use = picker.getByRole('button', { name: /^Use this/ })
  const same = picker.getByRole('checkbox', { name: /^Use the same on / })
  const input = picker.locator('input[type=file]')
  const still = p.locator('.phone .feed img')
  const shot = (name) =>
    process.env.SCREENSHOT_COVER &&
    p.screenshot({ path: process.env.SCREENSHOT_COVER + name + '.png' })
  const youtube = p.getByRole('checkbox', { name: 'YouTube Short' })
  const names = { Instagram: 'Instagram Reel', YouTube: 'YouTube Short' }
  const on = async (platform) => {
    if ((await look.innerText()) !== names[platform]) await pick(look, names[platform])
  }
  // What each platform has, by the images on its phone.
  const src = async (platform) => {
    await on(platform)
    return (await chip.locator('img').count()) ? chip.locator('img').getAttribute('src') : ''
  }
  const both = async () => [await src('Instagram'), await src('YouTube')]
  const open = async (platform, from) => {
    await on(platform)
    await chip.click()
    await picker.waitFor()
    if (from) await picker.getByRole('button', { name: from }).click()
  }
  const confirm = async () => {
    await use.click()
    await picker.waitFor({ state: 'detached' })
  }
  const focused = (el) => el.evaluate((el) => el === document.activeElement)
  let uploads = 0
  const count = (r) => {
    if (r.url().endsWith('/api/images')) uploads++
  }
  p.on('request', count)
  const image = (color) => ({
    name: color + '.png',
    mimeType: 'image/png',
    buffer: execFileSync('ffmpeg', [
      ...['-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=900x1600`],
      ...['-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1'],
    ]),
  })
  const add = async (platform, color, together) => {
    await open(platform, 'Upload image')
    await input.setInputFiles(image(color))
    if (together !== undefined) await same.setChecked(together)
    const saved = p.waitForResponse('**/api/images')
    await use.click()
    const { id } = await (await saved).json()
    await picker.waitFor({ state: 'detached' })
    await chip.locator(`img[src$="${id}"]`).waitFor()
    return '/api/media/' + id
  }
  // It's on the screen, clear of what each app has there.
  for (const platform of ['Instagram', 'YouTube']) {
    await on(platform)
    for (const width of [1200, 800, 375, 320]) {
      await resize({ width, height: 930 })
      const { button, screen, others } = await p.evaluate(() => {
        const box = (el) => el.getBoundingClientRect().toJSON()
        const button = document.querySelector('.cover-button')
        return {
          button: box(button),
          screen: box(button.closest('.screen')),
          others: [...document.querySelectorAll('.screen svg, .screen .rail')]
            .filter((el) => !button.contains(el) && el.checkVisibility())
            .map(box),
        }
      })
      assert.ok(button.left > screen.left && button.right < screen.right)
      assert.ok(button.height >= (width > 740 ? 36 : 42))
      for (const x of others)
        assert.ok(
          x.bottom <= button.top || x.top >= button.bottom || x.right <= button.left,
          `${platform} at ${width}px hides something`,
        )
    }
  }
  await resize({ width: 1200, height: 930 })
  assert.deepEqual(await both(), ['', ''])
  // One image is enough for both platforms, and is only uploaded once.
  const red = await add('Instagram', 'red')
  assert.equal(uploads, 1)
  // The phone shows it until the video plays.
  await still.waitFor()
  assert.equal(await still.getAttribute('src'), red)
  await shot('chosen')
  assert.deepEqual(await both(), [red, red])
  await still.waitFor()
  await click('Play video')
  await still.waitFor({ state: 'detached' })
  await click('Pause video')
  await p.getByRole('button', { name: 'Play video' }).waitFor()
  assert.equal(await still.count(), 0)
  // Changing one leaves the other alone, and they stay apart from then on.
  const blue = await add('YouTube', 'blue', false)
  await still.waitFor()
  assert.deepEqual(await both(), [red, blue])
  const green = await add('YouTube', 'green')
  assert.deepEqual(await both(), [red, green])
  // One that's there already can be shared without choosing it again.
  const before = uploads
  await open('Instagram')
  assert.ok(await focused(use))
  assert.equal(await same.isChecked(), false)
  await same.check()
  await confirm()
  assert.deepEqual(await both(), [red, red])
  assert.equal(uploads, before)
  // Nothing changes until it's confirmed.
  await open('Instagram')
  await input.setInputFiles(image('gray'))
  await picker.locator('img[src^="blob:"]').waitFor()
  await picker.getByRole('button', { name: 'Go back' }).click()
  await picker.waitFor({ state: 'detached' })
  assert.deepEqual(await both(), [red, red])
  assert.equal(uploads, before)
  // A platform that's off still gets the image chosen before it's turned on.
  await youtube.uncheck()
  await open('Instagram')
  assert.equal(await same.count(), 0)
  await p.keyboard.press('Escape')
  const pink = await add('Instagram', 'pink')
  await pick(look, 'YouTube Short')
  await p.getByText('This post isn’t going to YouTube.').waitFor()
  assert.equal(await chip.count(), 0)
  await youtube.check()
  assert.deepEqual(await both(), [pink, pink])
  await open('YouTube')
  await picker.getByRole('button', { name: 'Remove thumbnail' }).click()
  await picker.waitFor({ state: 'detached' })
  assert.deepEqual(await both(), ['', ''])
  assert.equal(await still.count(), 0)
  p.off('request', count)
  await open('Instagram')
  await use.and(p.locator(':enabled')).waitFor()
  // The arrow keys work right away.
  const slider = picker.getByLabel('Frame', { exact: true })
  const at = Number(await slider.inputValue())
  await p.keyboard.press('ArrowRight')
  assert.ok(Number(await slider.inputValue()) > at)
  await same.uncheck()
  // Until the video is at the new time, its old frame can't be used.
  assert.equal(
    await slider.evaluate(async (el) => {
      const { set } = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )
      set.call(el, 1)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      await Promise.resolve()
      return document.querySelector('.cover-picker .primary').disabled
    }),
    true,
  )
  // Doubled text on a phone takes more lines, and none of it is cut off.
  await resize({ width: 375, height: 800 })
  const text = (size) =>
    p.evaluate((size) => (document.documentElement.style.fontSize = size), size)
  await text('32px')
  assert.ok(
    await picker.evaluate((el) =>
      [el, ...el.querySelectorAll('button')].every(
        (x) => x.scrollWidth <= x.clientWidth,
      ),
    ),
  )
  await text('')
  await resize({ width: 1200, height: 930 })
  await slider.fill('2')
  await p.waitForFunction(() => {
    const v = document.querySelector('.cover-picker video')
    return !v.seeking && Math.abs(v.currentTime - 2) < 0.1
  })
  // The stills along the slider are all there, and drawn from the video. Its
  // handle is as wide as one of them.
  await p.waitForFunction(() => {
    const strip = document.querySelector('.filmstrip')
    const c = strip.getContext('2d')
    const count = strip.width / 72
    return (
      Math.abs(strip.clientWidth / count - 36) < 3 &&
      Array.from({ length: count }, (_, i) =>
        c.getImageData((i + 0.5) * 72, 50, 1, 1).data,
      ).every(([r, , b, a]) => a === 255 && b > 200 && r < 60)
    )
  })
  // One frame at a time, and never past either end.
  const reached = (to) =>
    p.waitForFunction((to) => {
      const v = document.querySelector('.cover-picker video')
      return !v.seeking && Math.abs(v.currentTime - to) < 0.01
    }, to)
  const [back, next] = ['Previous frame', 'Next frame'].map((name) =>
    picker.getByRole('button', { name }),
  )
  await next.click()
  await reached(2 + 1 / 30)
  await back.click()
  await reached(2)
  await slider.press('Home')
  assert.equal(await slider.inputValue(), '0')
  assert.ok(await back.isDisabled())
  await slider.press('End')
  assert.ok(await next.isDisabled())
  await slider.fill('2')
  await reached(2)
  await shot('frames')
  // On a slow connection, it says what it's waiting for, and can be given up.
  const slowly = async () => {
    let store
    const slow = new Promise((resolve) => (store = resolve))
    await p.route('**/api/images', async (route) => {
      await slow
      return route.continue()
    }, { times: 1 })
    await use.click()
    await picker.getByRole('button', { name: 'Saving…' }).waitFor()
    assert.ok(await slider.isDisabled())
    return store
  }
  const abandoned = await slowly()
  const answer = p.waitForResponse('**/api/images')
  await picker.getByRole('button', { name: 'Go back' }).click()
  await picker.waitFor({ state: 'detached' })
  abandoned()
  await (await answer).finished()
  assert.deepEqual(await both(), ['', ''])
  await open('Instagram')
  await same.uncheck()
  await slider.fill('2')
  await reached(2)
  const store = await slowly()
  store()
  await picker.waitFor({ state: 'detached' })
  // The button that opened it has the focus again, and says what was chosen.
  const chosen = p.getByRole('button', { name: 'Change cover, Frame at 0:02.0' })
  await chosen.waitFor()
  assert.ok(await focused(chip))
  assert.deepEqual(
    await still.evaluate((img) => img.decode().then(() => [img.naturalWidth, img.naturalHeight])),
    [180, 320],
  )
  assert.equal(await src('YouTube'), '')
  // It opens again where it was left, and can be given up.
  await open('Instagram')
  await use.and(p.locator(':enabled')).waitFor()
  assert.equal(await slider.inputValue(), '2')
  await same.check()
  await confirm()
  await on('YouTube')
  await p.getByRole('button', { name: 'Change thumbnail, Frame at 0:02.0' }).waitFor()
  // Neither a broken image nor a lost connection costs the image there was, or
  // the one being chosen.
  await open('YouTube', 'Upload image')
  await same.uncheck()
  await input.setInputFiles({
    name: 'broken.png',
    mimeType: 'image/png',
    buffer: Buffer.from('no image'),
  })
  await picker.getByText(/This image can’t be opened/).waitFor()
  assert.ok(await use.isDisabled())
  const wide = { name: 'wide.png', mimeType: 'image/png', buffer: await p.screenshot() }
  await input.setInputFiles(wide)
  await picker.getByText(/edges are cropped/).waitFor()
  assert.equal(await picker.getByRole('alert').count(), 0)
  await shot('cropped')
  await p.route('**/api/images', (route) => route.abort(), { times: 1 })
  await use.click()
  await picker.getByText(/Can’t reach PostDrop/).waitFor()
  await p.waitForFunction(() => document.activeElement.matches('.cover-picker .primary'))
  await confirm()
  const yours = p.getByRole('button', { name: 'Change thumbnail, Your image' })
  await yours.waitFor()
  const made = (source, format, ...rest) =>
    execFileSync(
      'ffmpeg',
      ['-loglevel', 'error', '-f', 'lavfi', '-i', source, '-frames:v', '1'].concat(
        ['-pix_fmt', format, ...rest, '-c:v', 'png', '-f', 'image2pipe', 'pipe:1'],
      ),
      { maxBuffer: 5e7 },
    )
  // An image can also be dropped here, from either side. The phone behind it,
  // which takes videos, leaves it alone.
  const drop = async (name, type, buffer) => {
    const data = await p.evaluateHandle(
      ([name, type, bytes]) => {
        const data = new DataTransfer()
        const file = Uint8Array.from(atob(bytes), (x) => x.charCodeAt(0))
        data.items.add(new File([file], name, { type }))
        return data
      },
      [name, type, buffer.toString('base64')],
    )
    await picker.dispatchEvent('dragover', { dataTransfer: data })
    assert.equal(await p.locator('.dragging').count(), 0)
    await picker.dispatchEvent('drop', { dataTransfer: data })
  }
  await open('YouTube', 'Video frame')
  await drop('dropped.png', 'image/png', made('color=c=navy:s=900x1600', 'rgb24'))
  await picker.locator('img[src^="blob:"]').waitFor()
  await drop('reel.mp4', 'video/mp4', buffer)
  await picker.getByText(/This image can’t be opened/).waitFor()
  assert.equal(await p.locator('[role=status]').textContent(), '')
  // Transparent parts turn white, and any image ends up small enough.
  const width = (expected) =>
    p.waitForFunction(
      (expected) =>
        document.querySelector('.cover-picker img')?.naturalWidth === expected,
      expected,
    )
  const own = (name, buffer) =>
    input.setInputFiles({ name, mimeType: 'image/png', buffer })
  await own('clear.png', made('color=c=black@0:s=900x1601,format=rgba', 'rgba'))
  await p.waitForFunction(() => {
    const img = document.querySelector('.cover-picker img')
    if (img?.naturalHeight !== 1601) return false
    const c = document.createElement('canvas').getContext('2d')
    c.drawImage(img, 0, 0)
    return c.getImageData(5, 5, 1, 1).data[0] > 250
  })
  assert.equal(await picker.getByText(/edges are cropped|look blurry/).count(), 0)
  // High enough, but too narrow for more than a small part of it.
  await own('tall.png', made('color=c=gray:s=200x4000', 'rgb24'))
  await picker.getByText(/may look blurry/).waitFor()
  // Too large at the best quality, and at the next one.
  const noise = made('color=c=gray:s=1920x1920', 'rgb24', '-vf', 'noise=alls=100')
  assert.ok(noise.length > 8e6)
  await own('noise.png', noise)
  await width(1920)
  await confirm()
  const { type, size } = await p.evaluate(
    async (src) => {
      const { type, size } = await (await fetch(src)).blob()
      return { type, size }
    },
    await src('YouTube'),
  )
  assert.equal(type, 'image/jpeg')
  assert.ok(size > 5e5 && size <= 2 * 1024 ** 2, 'Stored ' + size)
  for (const width of [375, 320]) {
    await resize({ width, height: 800 })
    await open('YouTube')
    assert.equal(await overflow(), 0)
    await shot(width)
    await p.keyboard.press('Escape')
    await picker.waitFor({ state: 'detached' })
  }
  await resize({ width: 1200, height: 930 })
  // A frame leaves with its video. An image of one's own stays.
  const other = execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=s=180x320:r=30'],
    ...['-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'],
    ...['-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1'],
  ])
  const replace = (name, buffer) =>
    p
      .locator('.composer aside input[accept^=video]')
      .setInputFiles({ name, mimeType: 'video/mp4', buffer })
  await on('YouTube')
  // Until it's uploaded, there is nothing to take a frame from.
  let release
  const held = new Promise((resolve) => (release = resolve))
  await p.route('**/api/uploads', async (route) => {
    await held
    await route.continue()
  })
  await replace('other.mp4', other)
  await p.getByRole('button', { name: 'Cancel upload' }).waitFor()
  assert.equal(await chip.count(), 0)
  release()
  await p.getByText(/came from the old video/).waitFor({ timeout: 15000 })
  await p.unroute('**/api/uploads')
  await yours.waitFor()
  assert.equal(await src('Instagram'), '')
  // A video that only Instagram refuses says so, next to what helps.
  const slow = execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=s=180x320:r=10'],
    ...['-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'],
    ...['-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1'],
  ])
  const reel = p.locator('.channel').first()
  const attach = reel.locator('.picker')
  assert.match(await attach.getAttribute('class'), /secondary/)
  await replace('slow.mp4', slow)
  await p.getByText(/Instagram can’t use it\. Add a different/).waitFor({ timeout: 15000 })
  await reel.getByText('This video is 10 fps. Instagram needs 23–60.').waitFor()
  assert.match(await attach.getAttribute('class'), /primary/)
  const about = reel.getByRole('button', { name: 'About the video for Instagram' })
  const tip = p.getByRole('tooltip').filter({ hasText: 'Only Instagram gets this video' })
  await about.hover()
  await tip.waitFor()
  await p.mouse.move(0, 0)
  await tip.waitFor({ state: 'hidden' })
  await about.click()
  await tip.waitFor()
  if (process.env.SCREENSHOT_REFUSED)
    for (const size of [{ width: 1200, height: 930 }, { width: 375, height: 800 }]) {
      await resize(size)
      await about.scrollIntoViewIfNeeded()
      await p.screenshot({ path: `${process.env.SCREENSHOT_REFUSED}refused-${size.width}.png` })
      assert.ok((await overflow()) <= 0)
    }
  await resize({ width: 1200, height: 930 })
  await p.keyboard.press('Escape')
  await tip.waitFor({ state: 'hidden' })
  await reel.locator('input[accept^=video]').setInputFiles({
    name: 'slow-too.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.concat([slow, Buffer.from([0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65])]),
  })
  await p.getByText(/can’t use this one/).waitFor({ timeout: 15000 })
  // Instagram's own export goes with its frames, on both platforms.
  await p
    .locator('.channel')
    .first()
    .locator('input[accept^=video]')
    .setInputFiles({ name: 'export.mp4', mimeType: 'video/mp4', buffer })
  await p.getByRole('button', { name: 'Remove export.mp4' }).waitFor({ timeout: 15000 })
  await open('Instagram')
  await same.check()
  await confirm()
  const [frame, copy] = await both()
  assert.ok(frame && frame === copy)
  await click('Remove export.mp4')
  await p.getByText(/came from the old video/).waitFor()
  assert.deepEqual(await both(), ['', ''])
  // A video this browser can't show still leaves the upload. When the file on
  // this device is gone, the preview may notice first.
  await open('Instagram')
  await use.and(p.locator(':enabled')).waitFor()
  await p
    .locator('.phone video')
    .evaluate((v) => v.dispatchEvent(new Event('error')))
  await p.locator('.phone video[src^="/api/media/"]').waitFor()
  const fails = () =>
    picker.locator('video').evaluate((v) => v.dispatchEvent(new Event('error')))
  await fails()
  await picker.locator('video[src^="/api/media/"]').waitFor()
  await fails()
  const instead = picker.getByRole('button', { name: 'Upload an image instead' })
  await instead.waitFor()
  assert.ok(await focused(instead))
  assert.ok(await use.isDisabled())
  await instead.click()
  await picker.getByText(/Choose an image/).waitFor()
  await p.keyboard.press('Escape')
  await picker.waitFor({ state: 'detached' })
  await replace('reel.mp4', file.buffer)
  await p.getByText('reel.mp4').waitFor({ timeout: 15000 })
  // Kept for the draft that is saved, reopened and sent below.
  await open('Instagram')
  await same.uncheck()
  await confirm()
  await p.getByRole('button', { name: /^Change cover, Frame at 0:00/ }).waitFor()
  // The new video started to play, and stopped when this opened.
  await p.getByRole('button', { name: 'Play video' }).waitFor()
}
let file, look
try {
  await checkFirstVisit()
  await p.goto('http://localhost:5173')
  await p.getByRole('heading', { name: /One upload/ }).waitFor()
  const scheme = () =>
    p.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
  assert.equal(await scheme(), 'dark')
  const original = await heroLayout()
  await click('Switch to light mode')
  assert.deepEqual(await heroLayout(), original)
  await p.reload()
  await p.getByRole('button', { name: 'Switch to dark mode' }).waitFor()
  assert.equal(await scheme(), 'light')
  await checkHero()
  await checkScene()
  await p.locator('.theme-button').press('Enter')
  assert.equal(await scheme(), 'dark')
  await checkHero()
  await p.setViewportSize({ width: 1200, height: 930 })
  await click('Watch demo')
  await p.getByRole('dialog').getByText('alpine-lakes.mp4').waitFor()
  await click('Pause')
  await click('Next')
  await p
    .getByRole('dialog')
    .getByText('My favorite sunrise hike in Italy')
    .waitFor()
  await p.keyboard.press('Escape')
  await click('Pacific sunset')
  await p.getByText('pacific-sunset.mp4').waitFor()
  const walk = p.locator('#how')
  await walk.getByRole('button', { name: /Make each post/ }).click()
  await walk.getByText('Sunset spots in California').waitFor()
  await click('Watch demo with Pacific sunset')
  await p.getByRole('dialog').getByText('pacific-sunset.mp4').waitFor()
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 375, height: 800 })
  await walk.getByRole('button', { name: /Schedule/ }).press('Enter')
  await walk.getByText('Today, 5:30 PM').waitFor()
  await walk.getByText('Today, 8:00 PM').waitFor()
  await click('Amalfi Coast')
  await walk.getByText('Today, 10:30 AM').waitFor()
  await walk.getByRole('button', { name: /Upload/ }).click()
  await walk.getByText('amalfi-coast.mp4').waitFor()
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 375)
  await p.reload()
  await p.setViewportSize({ width: 375, height: 800 })
  // Escape and a press beside the menu close it.
  const menu = p.getByRole('button', { name: 'Menu', exact: true })
  for (const leave of [
    () => p.keyboard.press('Escape'),
    () => p.mouse.click(20, 700),
  ]) {
    await menu.click()
    assert.equal(await menu.getAttribute('aria-expanded'), 'true')
    await leave()
    assert.equal(await menu.getAttribute('aria-expanded'), 'false')
  }
  await click('Menu')
  await p.getByRole('link', { name: 'FAQ' }).click()
  await p.locator('#faq summary').first().click()
  await p.getByText(/only posts you confirm/).waitFor()
  // The policies open for anyone, in the built site as in development.
  for (const [name, title] of [
    ['Privacy', 'Privacy policy'],
    ['Terms', 'Terms of service'],
  ]) {
    await p.goto('http://localhost:5173/')
    await p.locator('footer').getByRole('link', { name }).click()
    await heading(title)
    await p.getByText(/hasn’t published|Email .+@/).first().waitFor()
    await p.reload()
    await heading(title)
    assert.equal(await overflow(), 0)
  }
  await p.goto('http://localhost:5173/privacy#delete')
  await p.getByRole('heading', { name: 'Delete your data' }).waitFor()
  await p.goto('http://localhost:5173/sign-in?error=access_denied')
  await p.getByRole('alert').filter({ hasText: /Google sign-in was canceled/ }).waitFor()
  assert.equal(new URL(p.url()).search, '')
  await heading('Sign in to your studio')
  // What people agree to comes before the button that means they do.
  const agree = p.locator('#agree')
  assert.match(await agree.innerText(), /By continuing, you agree/)
  for (const [name, path] of [
    ['terms', '/terms'],
    ['privacy policy', '/privacy'],
  ])
    assert.equal(
      await agree.getByRole('link', { name, exact: true }).getAttribute('href'),
      path,
    )
  assert.ok(
    (await agree.boundingBox()).y <
      (await p.getByRole('button', { name: 'Continue with Google' }).boundingBox()).y,
  )
  for (const width of [320, 375, 844]) {
    await p.setViewportSize({ width, height: width === 844 ? 390 : 700 })
    assert.equal(await overflow(), 0)
  }
  await click('Switch to light mode')
  await p.route('**/api/auth/sign-in/social', (route) => route.abort(), { times: 1 })
  await click('Continue with Google')
  await p.getByText(/Can’t reach PostDrop/).waitFor()
  assert.ok(await p.getByRole('button', { name: 'Continue with Google' }).isEnabled())
  await click('Switch to dark mode')
  await p.getByRole('link', { name: 'Back home' }).click()
  await p.setViewportSize({ width: 1200, height: 930 })
  await click('Get started')
  await heading('Create your studio')
  assert.equal(await p.locator('[name=password]').count(), 0)
  await google()
  await heading('Create')
  assert.doesNotMatch(
    await p.getByRole('navigation', { name: 'Studio' }).innerText(),
    /\d/,
  )
  await visit('Scheduled')
  await p.getByText(/Nothing is scheduled/).waitFor()
  await visit('Drafts')
  await p.getByText(/No drafts yet/).waitFor()
  await visit('History')
  await p.getByRole('link', { name: 'Create a post' }).click()
  await heading('Create')
  // The video sits right of the text, or above it on a phone.
  for (const width of [1900, 1200, 800, 375]) {
    await p.setViewportSize({ width, height: 900 })
    const [video, text, save] = await p.evaluate(() =>
      ['.composer aside', '.editor', '.head .secondary'].map((selector) =>
        document.querySelector(selector).getBoundingClientRect().toJSON(),
      ),
    )
    if (width === 375) assert.ok(video.bottom <= text.top)
    else {
      assert.ok(text.right < video.left && text.top === video.top)
      assert.equal(Math.round(save.right), Math.round(video.right))
    }
    assert.equal(await overflow(), 0)
  }
  await p.setViewportSize({ width: 1200, height: 930 })
  // Without a video there's nothing to choose an image for.
  assert.equal(await p.locator('.cover-button').count(), 0)
  if (process.env.SCREENSHOT_CREATE)
    await p.screenshot({ path: process.env.SCREENSHOT_CREATE })
  await checkGutters()
  await click('Collapse sidebar')
  await p.locator('.sidebar').evaluate((el) =>
    Promise.all(el.getAnimations().map((run) => run.finished)),
  )
  await checkGutters()
  // Collapsed, the screens sit in the middle and the rest at the bottom.
  for (const height of [930, 480]) {
    await resize({ width: 1200, height })
    const { icons, room, foot, cut } = await p.evaluate(() => {
      const box = (el) => el.getBoundingClientRect()
      const side = document.querySelector('.sidebar')
      const links = [...side.querySelectorAll('nav a')].map(box)
      return {
        icons: links.map((x) => [x.width, x.height, x.top]),
        room: [links[0].top - box(side.querySelector('.side-top')).bottom,
          links.at(-1).top - links.at(-2).bottom],
        foot: innerHeight - box(side.querySelector('.profile')).bottom,
        cut: side.scrollHeight - side.clientHeight,
      }
    })
    for (const [width, size] of icons) assert.ok(width >= 40 && size >= 40)
    if (height === 930) {
      assert.ok(icons[1][2] - icons[0][2] >= icons[0][1] + 6)
      assert.ok(Math.abs(room[0] - room[1]) <= 8, room.join())
    }
    assert.ok(foot >= 0 && cut === 0, 'Avatar is cut off at ' + height)
  }
  await resize({ width: 1200, height: 930 })
  // The button that expands is right under the logo.
  const logo = await p.locator('.sidebar .brand').boundingBox()
  const expand = await p.getByRole('button', { name: 'Expand sidebar' }).boundingBox()
  const below = expand.y - logo.y - logo.height
  assert.ok(below >= 0 && below <= 8, 'Expand is not under the logo: ' + below)
  assert.ok(Math.abs(expand.x + expand.width / 2 - logo.x - logo.width / 2) <= 1)
  const motion = await p.context().newPage()
  motion.on('pageerror', (e) => errors.push(e.message))
  await checkHighlight(motion, 'http://localhost:5173/')
  await checkPlaces(motion, 'http://localhost:5173/')
  await motion.close()
  // The name of an icon shows beside it, for a mouse and for the keyboard.
  const drafts = p.locator('.sidebar nav a[href="#drafts"]')
  await drafts.hover()
  await drafts.getByText('Drafts').filter({ visible: true }).waitFor()
  // The button moves, and stays in focus.
  await p.getByRole('button', { name: 'Expand sidebar' }).press('Enter')
  const collapse = p.getByRole('button', { name: 'Collapse sidebar' })
  assert.ok(await collapse.evaluate((el) => el === document.activeElement))
  await collapse.press('Enter')
  await p.reload()
  await click('Expand sidebar')
  await p.getByRole('button', { name: 'Collapse sidebar' }).waitFor()
  assert.equal(await scheme(), 'dark')
  await checkProfile()
  file = {
    name: 'reel.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.concat([buffer, Buffer.alloc(16 * 1024 * 1024)]),
  }
  const parts = []
  let resume
  const resumed = new Promise((resolve) => (resume = resolve))
  // Never answered, so the upload stays where it is until it's canceled.
  const canceled = new Promise(() => {})
  await p.route('**/api/uploads/*/local/*', async (route) => {
    const part = Number(route.request().url().split('/').at(-1))
    parts.push(part)
    if (parts.length === 2) return route.abort()
    if (parts.length === 3) await canceled
    if (parts.length === 4) await resumed
    return route.continue()
  })
  const phone = p.locator('.phone')
  look = dropdown(p, 'Preview as')
  await phone.getByText('Add your video').waitFor()
  // The prompt is mid-screen, clear of the app's icons, and all of it works.
  for (const width of [1200, 800, 375]) {
    await p.setViewportSize({ width, height: 930 })
    const [prompt, feed, rail] = await p.evaluate(() =>
      ['.prompt', '.feed', '.rail'].map((selector) =>
        document.querySelector(selector).getBoundingClientRect().toJSON(),
      ),
    )
    const middle = (box) => box.top + box.height / 2
    assert.ok(Math.abs(middle(prompt) - middle(feed)) < 12)
    if (width > 375) assert.ok(prompt.right <= rail.left)
  }
  await p.setViewportSize({ width: 1200, height: 930 })
  const [chooser] = await Promise.all([
    p.waitForEvent('filechooser'),
    phone.locator('.feed').click({ position: { x: 40, y: 80 } }),
  ])
  assert.equal(chooser.isMultiple(), false)
  await p.locator('.composer input[accept^=video]').first().setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from('no video'),
  })
  await p.getByText('Choose an MP4 or MOV video.').waitFor()
  assert.equal(await phone.locator('video').count(), 0)
  await p.locator('.composer input[accept^=video]').first().setInputFiles(file)
  // A connection that breaks for a moment is tried again by itself.
  await p.getByText('Connection lost. Trying again…').waitFor({ timeout: 15000 })
  await p.getByText(/^Uploading \d+%/).waitFor({ timeout: 15000 })
  assert.match(await p.title(), /^\d+% · Create • PostDrop$/)
  await click('Cancel upload')
  await p.getByText(/^Upload canceled/).waitFor()
  assert.equal(await p.title(), 'Create • PostDrop')
  // A canceled upload leaves nothing behind that looks ready to post.
  await phone.getByText('Add your video').waitFor()
  await p.reload()
  await p.locator('.composer input[accept^=video]').first().setInputFiles(file)
  await fromProfile('Sign out')
  await p.getByRole('heading', { name: /during the upload/ }).waitFor()
  await click('Stay signed in')
  // The preview plays from this device and works before the upload is over.
  const paused = (is) =>
    p.waitForFunction(
      (is) => document.querySelector('.phone video').paused === is,
      is,
    )
  await phone.locator('video[src^="blob:"]').waitFor()
  await paused(false)
  await pick(look, 'YouTube Short')
  await phone.getByText('Subscribe', { exact: true }).waitFor()
  await click('Pause video')
  await paused(true)
  // Writing doesn't have to wait for it, but what needs the video does.
  const long = 'A title that is as long as YouTube takes them '.repeat(3)
  await p.getByLabel('Title').fill(long.slice(0, 100))
  await p.getByText('100 of 100 characters').waitFor()
  assert.equal(await p.getByRole('button', { name: 'Save draft' }).isDisabled(), true)
  if (process.env.SCREENSHOT_ACCOUNTS)
    await p.screenshot({ path: `${process.env.SCREENSHOT_ACCOUNTS}uploading.png` })
  resume()
  await p.getByText('reel.mp4').waitFor({ timeout: 15000 })
  await p.getByText('Video uploaded.').waitFor()
  assert.deepEqual(parts, [1, 2, 2, 2])
  assert.equal(await p.getByLabel('Title').inputValue(), long.slice(0, 100))
  assert.equal(await phone.locator('video[src^="blob:"]').count(), 1)
  // It follows the text being written, and the platforms that are left.
  await p.getByPlaceholder('Write your Reel caption…').fill('First line\nSecond line')
  await phone.getByText('First line').waitFor()
  assert.equal(await look.innerText(), 'Instagram Reel')
  await phone.getByRole('button', { name: 'First line' }).click()
  await phone.locator('.open').waitFor()
  await p.getByRole('checkbox', { name: 'Instagram Reel' }).uncheck()
  assert.equal(await look.innerText(), 'YouTube Short')
  await pick(look, 'Instagram Reel')
  await p.getByText('This post isn’t going to Instagram.').waitFor()
  await p.getByRole('checkbox', { name: 'Instagram Reel' }).check()
  await p.getByPlaceholder('Write your Reel caption…').fill('')
  await p.getByLabel('Title').fill('My test draft')
  await phone.getByText('My test draft').waitFor()
  // Long text gets a taller field, up to a limit.
  const about = p.getByPlaceholder('Tell viewers more about this video…')
  const lines = async (count) => {
    await about.fill(Array(count).fill('Line').join('\n'))
    return about.evaluate((el) => ({
      height: el.offsetHeight,
      scrolls: el.scrollHeight > el.clientHeight,
    }))
  }
  const before = p.viewportSize()
  for (const width of [before.width, 390]) {
    await resize({ ...before, width })
    const [empty, four, eight, twelve, many] = [
      await lines(0),
      await lines(4),
      await lines(8),
      await lines(12),
      await lines(60),
    ]
    assert.equal(empty.height, four.height)
    assert.ok(eight.height > four.height && twelve.height > eight.height)
    assert.equal(many.height, twelve.height)
    assert.deepEqual(
      [four, eight, twelve, many].map((size) => size.scrolls),
      [false, false, false, true],
    )
  }
  await resize(before)
  await about.fill('')
  await checkCovers()
  // It doesn't play on behind another page.
  await click('Play video')
  await paused(false)
  await visit('Drafts')
  await paused(true)
  await visit('Create')
  // When the file on this device is gone, the uploaded copy takes over.
  const breakVideo = () =>
    phone
      .locator('video')
      .evaluate((v) => v.dispatchEvent(new Event('error')))
  await breakVideo()
  await phone.locator('video[src^="/api/media/"]').waitFor()
  await p.getByLabel('Title').fill('My test draft')
  await pick(dropdown(p, 'Visibility'), 'Private')
  await pick(dropdown(p, 'Made for kids?'), 'No')
  await click('Save draft')
  await p.getByText('Draft saved.').waitFor()
  await p.getByLabel('Title').fill('Unsaved title')
  await visit('Drafts')
  await visit('Create')
  assert.equal(await p.getByLabel('Title').inputValue(), 'Unsaved title')
  // A refresh starts over, without the video or the text.
  await p.reload()
  await heading('Create')
  await phone.getByText('Add your video').waitFor()
  assert.equal(await phone.locator('video').count(), 0)
  assert.equal(await p.getByLabel('Title').inputValue(), '')
  // Until then, unsaved work is only given up on purpose.
  await visit('Drafts')
  await p.locator('.draft img[src^="/api/media/"]').first().evaluate((img) => img.decode())
  await p.getByRole('button', { name: /^My test draft/ }).click()
  await heading('Edit draft')
  await phone
    .getByRole('img', { name: /^Frame at 0:00/ })
    .evaluate((img) => img.decode())
  await p.getByLabel('Title').fill('Unsaved title')
  // A saved video can be large, so it waits for a tap.
  await phone.locator('video[src^="/api/media/"]').waitFor()
  await paused(true)
  // A format this browser can't show gets an explanation.
  await breakVideo()
  await phone.getByText(/This browser can’t play this video/).waitFor()
  assert.ok(
    await p.evaluate(() => {
      const text = document.querySelector('.unplayable').getBoundingClientRect()
      const screen = document.querySelector('.feed').getBoundingClientRect()
      return text.top > screen.top && text.bottom < screen.bottom
    }),
  )
  await visit('Drafts')
  await p.getByRole('button', { name: 'Delete My test draft' }).waitFor()
  await p.getByRole('button', { name: /^My test draft/ }).click()
  await heading('Edit draft')
  assert.equal(await p.getByLabel('Title').inputValue(), 'Unsaved title')
  await click('New post')
  await p.getByRole('dialog').getByText(/unsaved changes will be lost.*stays in Drafts/).waitFor()
  await click('Keep editing')
  assert.equal(await p.getByLabel('Title').inputValue(), 'Unsaved title')
  await click('New post')
  await click('Start new post')
  await heading('Create')
  assert.equal(await p.getByLabel('Title').inputValue(), '')
  // With nothing to clear, there's nothing to ask.
  await click('New post')
  assert.equal(await p.getByRole('dialog').count(), 0)
  await visit('Drafts')
  // An image saved before there was a video isn't hidden, and can be removed.
  await p.route(
    '**/api/posts/*',
    async (route) => {
      const response = await route.fetch()
      const post = await response.json()
      post.video = post.extra = null
      post.draft.cover.frame = null
      await route.fulfill({ response, json: post })
    },
    { times: 1 },
  )
  await p.getByRole('button', { name: /^My test draft/ }).click()
  await p.getByRole('button', { name: 'Change cover, Your image' }).click()
  assert.equal(await p.getByRole('button', { name: 'Video frame' }).count(), 0)
  if (process.env.SCREENSHOT_COVER)
    await p.screenshot({ path: process.env.SCREENSHOT_COVER + 'leftover.png' })
  await click('Remove cover')
  await p.locator('.cover-button').waitFor({ state: 'detached' })
  await click('New post')
  await click('Start new post')
  await heading('Create')
  await visit('Drafts')
  await p.getByRole('button', { name: /^My test draft/ }).click()
  await heading('Edit draft')
  assert.equal(await p.getByLabel('Title').inputValue(), 'My test draft')
  await p.waitForFunction(() => document.querySelector('video')?.readyState > 0)
  await p.setViewportSize({ width: 375, height: 800 })
  assert.equal(
    await p.evaluate(() => document.body.scrollWidth - innerWidth),
    0,
  )
  await p.getByRole('button', { name: 'Connect Instagram' }).click()
  await heading('Connected accounts')
  await p.getByText(/Demo — no live publishing/).waitFor()
  for (const [name, label] of [
    ['instagram', 'Instagram'],
    ['youtube', 'YouTube'],
  ]) {
    await click('Connect ' + name)
    await click('Connect account')
    await p.getByRole('button', { name: `Add ${label} account` }).waitFor()
  }
  // The note below the cards is as far from them as they are from each other.
  const gaps = await p.evaluate(() => {
    const [one, two] = document.querySelectorAll('#connections > .card')
    const box = (el) => el.getBoundingClientRect()
    return [
      box(two).top - box(one).bottom,
      box(two.nextElementSibling).top - box(two).bottom,
    ]
  })
  assert.deepEqual(gaps, [16, 16])
  if (process.env.SCREENSHOT_ACCOUNTS)
    for (const width of [1200, 375]) {
      await p.setViewportSize({ width, height: 800 })
      await p.screenshot({ path: `${process.env.SCREENSHOT_ACCOUNTS}${width}.png` })
    }
  assert.equal(await overflow(), 0)
  await visit('Create')
  // An only account needs no choosing.
  assert.equal(await p.locator('.picks').count(), 0)
  await p.getByText('2 accounts selected').waitFor()
  const dialog = p.locator('dialog[open]')
  // One line of the review, by its label.
  const detail = (label) =>
    dialog.locator('.option').filter({ has: p.getByText(label, { exact: true }) }).locator('dd')
  const shot = async (name) => {
    if (process.env.SCREENSHOT_ACCOUNTS)
      await p.screenshot({
        path: `${process.env.SCREENSHOT_ACCOUNTS}${name}.png`,
      })
  }
  const tomorrow = new Date(Date.now() + 86400000)
  const schedule = async () => {
    await click('Schedule')
    await dialog
      .getByLabel(/Publishing starts/)
      .fill(
        new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16),
      )
  }
  await click('Schedule')
  assert.equal(
    await dialog.getByRole('button', { name: 'Confirm' }).isEnabled(),
    false,
  )
  await click('Go back')
  await schedule()
  await click('Go back')
  await visit('Scheduled')
  assert.equal(await p.locator('.record').count(), 0)
  await visit('Create')
  await click('Simulate now')
  await dialog.getByText(/No live publishing/).waitFor()
  assert.equal(await detail('Visibility').innerText(), 'Private')
  assert.match(await detail('Cover').innerText(), /^Frame at 0:00/)
  await dialog.getByLabel('Simulate a failure on @sample.creator').check()
  // Held back until the dialog was seen waiting for it.
  let release
  const held = new Promise((resolve) => (release = resolve))
  await p.route('**/api/jobs', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })
  await click('Confirm')
  await dialog.getByText('Publishing your post').waitFor()
  await dialog.getByText(/Keep this page open/).waitFor()
  assert.equal(await dialog.getByRole('progressbar').count(), 2)
  await shot('progress')
  release()
  // It follows each account to its own end.
  await dialog.getByText('Your post needs attention').waitFor({ timeout: 20000 })
  await dialog.locator('.status.failed').waitFor()
  await dialog.getByText(/^This failure was simulated/).waitFor()
  await dialog.locator('.status.published').waitFor()
  assert.equal(await dialog.getByRole('progressbar').count(), 0)
  await shot('progress-over')
  await p.unroute('**/api/jobs')
  await click('Done')
  await dialog.waitFor({ state: 'detached' })
  await visit('History')
  await p.locator('.record .failed').waitFor({ timeout: 12000 })
  await p.locator('.record .published').waitFor({ timeout: 12000 })
  assert.equal(await overflow(), 0)
  await checkThemes()
  const size = p.viewportSize()
  await p.setViewportSize({ width: 1200, height: 800 })
  const starts = await p
    .locator('.record .status')
    .evaluateAll((tags) =>
      tags.map((tag) => Math.round(tag.getBoundingClientRect().x)),
    )
  assert.equal(starts.length, 2)
  assert.equal(new Set(starts).size, 1, 'Status tags must line up')
  await p.setViewportSize(size)
  await p.getByRole('link', { name: 'History, 1 to review' }).waitFor()
  // One platform is still to go, so it stays a draft.
  await visit('Drafts')
  await p.getByText('Published on YouTube', { exact: true }).waitFor()
  assert.equal(await overflow(), 0)
  await visit('History')
  assert.equal(await p.getByRole('button', { name: /^Delete / }).count(), 0)
  await click('Review and retry')
  await heading('Edit draft')
  await click('Retry @sample.creator')
  await click('Confirm')
  // The failure before this one isn't its outcome.
  await dialog.getByText('Publishing your post').waitFor()
  // Without waiting for it, a message tells how it ended.
  await click('Continue in background')
  await dialog.waitFor({ state: 'detached' })
  await p.getByText('Published to 1 account.').waitFor({ timeout: 20000 })
  await visit('History')
  await p.locator('.record .published').nth(1).waitFor({ timeout: 12000 })
  // Each says when, in full, with nothing to open.
  const times = await p.locator('.record time').allInnerTexts()
  assert.equal(times.length, 2)
  for (const time of times) assert.match(time, new RegExp(String(new Date().getFullYear())))
  assert.equal(await p.locator('.record button').count(), 0)
  // Now that it's out everywhere, it can only be deleted from here.
  await p.getByRole('button', { name: 'Open post', exact: true }).waitFor()
  await p.getByRole('button', { name: 'Delete My test draft' }).first().click()
  await dialog.getByText(/Anything already published stays/).waitFor()
  await click('Keep draft')
  assert.equal(await overflow(), 0)
  await visit('Drafts')
  await p.getByText('No drafts yet').waitFor()
  // Saving it as it is doesn't make it a draft again, and says so.
  await visit('History')
  await p.getByRole('button', { name: 'Open post', exact: true }).click()
  await heading('Edit post')
  await click('Save draft')
  await p.getByText(/already published, so it’s in History/).waitFor()
  assert.equal(await p.getByText('Draft saved.').count(), 0)
  await click('New post')
  await dialog.getByText(/is saved and stays in History/).waitFor()
  await shot('new-post')
  await click('Keep editing')
  await heading('Edit post')

  // A second channel with its own text, on the same draft.
  const second = 'Sample channel 2'
  await visit('Accounts')
  await click('Add YouTube account')
  await dialog.getByText('Connect this account?').waitFor()
  await dialog.getByText(second).waitFor()
  await shot('connect')
  await click('Cancel')
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await p.getByText('Not connected yet').count(), 0)
  // Closed without an answer, it waits in the list.
  await click('Add YouTube account')
  await dialog.waitFor()
  await p.keyboard.press('Escape')
  await p.getByText('Not connected yet').waitFor()
  await click('Finish connecting ' + second)
  // A failure is told in the dialog, where it can be tried again.
  await p.route('**/api/confirm', (route) => route.abort(), { times: 1 })
  await click('Connect account')
  await dialog.getByRole('alert').getByText(/Can’t reach PostDrop/).waitFor()
  await click('Connect account')
  await p.getByRole('button', { name: 'Options for ' + second }).waitFor()
  await dialog.waitFor({ state: 'detached' })
  // Each channel shows its Google account, until emails are hidden anywhere.
  const emails = p.locator('#connections').getByText(/^sample(-2)?@example\.com$/)
  const covered = p.locator('#connections').getByRole('img', { name: 'Email hidden' })
  assert.deepEqual(await emails.allInnerTexts(), ['sample@example.com', 'sample-2@example.com'])
  const hideEmail = async () => {
    await p.locator('.profile').click()
    await click('Hide email')
    await p.keyboard.press('Escape')
  }
  await hideEmail()
  assert.deepEqual([await emails.count(), await covered.count()], [0, 2])
  await shot('hidden-emails')
  await option('Sample channel', 'Disconnect')
  await dialog.getByRole('img', { name: 'Email hidden' }).waitFor()
  await click('Stay connected')
  await dialog.waitFor({ state: 'detached' })
  // A new tab keeps the choice, and changing it there changes it here too.
  const tab = await p.context().newPage()
  await tab.goto(p.url())
  await tab.locator('#connections').getByRole('img', { name: 'Email hidden' }).nth(1).waitFor()
  await tab.evaluate(() => localStorage.setItem('postdrop-email', 'shown'))
  await tab.close()
  await emails.nth(1).waitFor()
  assert.equal(await covered.count(), 0)
  await option('Sample channel', 'Reconnect')
  await dialog.getByText('Reconnect this account?').waitFor()
  await shot('reconnect')
  await click('Go back')
  await dialog.waitFor({ state: 'detached' })
  // The menu that led there has the focus again.
  assert.equal(
    await p.evaluate(() => document.activeElement.ariaLabel),
    'Options for Sample channel',
  )
  await option('Sample channel', 'Reconnect')
  await click('Continue')
  await dialog.getByText(/already connected/).waitFor()
  await click('Renew access')
  await p.getByText(/already connected/).waitFor({ state: 'detached' })
  assert.equal(await overflow(), 0)
  await visit('Create')
  const goes = p.getByRole('button', { name: ', YouTube accounts' })
  const customize = (name) =>
    posting(p, 'YouTube', () => click('Customize ' + name))
  const include = (on) =>
    posting(p, 'YouTube', (list) =>
      list.getByRole('checkbox', { name: second, exact: true }).setChecked(on),
    )
  assert.equal(await goes.innerText(), 'Sample channel')
  await posting(p, 'YouTube', async (list) => {
    // With one account, there's nothing to tell apart.
    assert.equal(await list.getByRole('button', { name: /^Customize/ }).count(), 0)
    await list.getByRole('checkbox', { name: second, exact: true }).check()
    await shot('destinations')
  })
  assert.equal((await goes.innerText()).replace(/\s+/g, ' '), 'Sample channel +1')
  await customize(second)
  const own = p
    .getByRole('group', { name: 'Text for ' + second })
    .getByLabel('Title')
  assert.equal(await own.inputValue(), 'My test draft')
  // It's ready to be written.
  assert.equal(await own.evaluate((el) => el === document.activeElement), true)
  await own.fill('Second channel title')
  // Its image is its own too. The other channel keeps the shared one.
  const texts = p.getByRole('group', { name: 'Text for ' + second })
  const still = p.locator('dialog.cover-picker')
  await texts.getByText('YouTube picks a frame.').waitFor()
  await texts.getByRole('button', { name: 'Choose thumbnail' }).click()
  assert.equal(await still.getByRole('checkbox').count(), 0)
  await click('Use this frame')
  await texts.getByText(/^Frame at 0:00/).waitFor()
  assert.equal(await look.innerText(), 'Short, ' + second)
  await p.locator('.phone').getByRole('button', { name: /^Change thumbnail/ }).waitFor()
  await pick(look, 'Short, Sample channel')
  await p.locator('.phone').getByRole('button', { name: 'Choose thumbnail' }).waitFor()
  await p.getByText('1 account selected').waitFor()
  assert.equal(await overflow(), 0)
  await schedule()
  await dialog.getByText('Second channel title').waitFor()
  assert.match(await detail('Thumbnail').innerText(), /^Frame at 0:00/)
  await click('Confirm')
  await p.getByText('Scheduled for 1 account.').waitFor()
  await own.fill('Better title')
  await texts.getByRole('button', { name: 'Change thumbnail' }).click()
  await still.getByRole('button', { name: 'Remove thumbnail' }).click()
  await click('Update scheduled post')
  await dialog.getByText('Better title').waitFor()
  assert.equal(await detail('Thumbnail').count(), 0)
  await click('Confirm')
  await p.getByText('Updated for 1 account.').waitFor()
  // Text of its own that is brought back has no frame of a replaced video.
  await texts.getByRole('button', { name: 'Choose thumbnail' }).click()
  await click('Use this frame')
  await texts.getByText(/^Frame at/).waitFor()
  await click('Use shared text for ' + second)
  const swap = async (name, buffer) => {
    await p
      .locator('.composer aside input[accept^=video]')
      .setInputFiles({ name, mimeType: 'video/mp4', buffer })
    await p.locator('aside').getByText(name).waitFor({ timeout: 15000 })
  }
  await swap('export.mp4', buffer)
  await customize(second)
  await texts.getByText('YouTube picks a frame.').waitFor()
  await swap('reel.mp4', file.buffer)
  await include(false)
  await p.getByText(/Not selected above, but still scheduled/).waitFor()
  await include(true)
  assert.equal(await own.inputValue(), 'Better title')
  await customize('Sample channel')
  await visit('Scheduled')
  await p.locator('.record').getByText('Better title').waitFor()
  await visit('Accounts')
  await option(second, 'Disconnect')
  await dialog.getByText(/1 scheduled post won’t publish/).waitFor()
  await shot('disconnect')
  await click('Stay connected')
  await option(second, 'Disconnect')
  await click('Disconnect')
  await p
    .getByRole('button', { name: 'Options for ' + second })
    .waitFor({ state: 'detached' })
  await visit('Scheduled')
  await p.getByText(/Account disconnected/).waitFor()
  await visit('Create')
  await p.getByText(/no longer connected/).waitFor()
  await click('Remove')
  await p.getByText(/no longer connected/).waitFor({ state: 'detached' })
  // The only account left has its own text. It can't be unticked, only shared.
  assert.equal(
    await p.getByRole('checkbox', { name: 'Sample channel', exact: true }).count(),
    0,
  )
  await click('Use shared text for Sample channel')
  assert.equal(await p.locator('.picks').count(), 0)
  await click('Cancel schedule for ' + second)
  await click('Confirm')
  await p.getByText('Schedule canceled for 1 account.').waitFor()
  await visit('History')
  // One video, with a line for each account it was meant for.
  assert.equal(await p.locator('.record').count(), 3)
  assert.equal(await p.locator('article').count(), 1)
  await click('Canceled')
  assert.equal(await p.locator('.record').count(), 1)
  await click('All')
  await pick(dropdown(p, 'Filter by account'), 'Sample channel')
  assert.equal(await p.locator('.record').count(), 1)
  assert.equal(await overflow(), 0)
  if (process.env.SCREENSHOT)
    await p.screenshot({ path: process.env.SCREENSHOT, fullPage: true })
  // The same draft is saved in another tab meanwhile.
  await visit('Create')
  await click('Save draft')
  await p.getByText('Draft saved.').waitFor()
  await p.evaluate(async () => {
    const [{ id, draft }] = await (await fetch('/api/posts')).json()
    await fetch('/api/posts/' + id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...draft, description: 'Other tab' }),
    })
  })
  await p.getByLabel('Title').fill('My copy')
  await click('Save draft')
  await dialog.getByText(/changed in another tab/).waitFor()
  await click('Save as new draft')
  await p.getByText('Draft saved.').waitFor()
  await visit('Drafts')
  await click('Delete My copy')
  await click('Delete draft')
  await p.getByText('Draft deleted.').waitFor()
  await click('Delete My test draft')
  await click('Keep draft')
  assert.equal(await p.locator('.draft').count(), 1)
  await click('Delete My test draft')
  await click('Delete draft')
  await p.getByText('Draft deleted.').waitFor()
  assert.equal(await p.locator('.draft').count(), 0)
  await visit('Create')
  await heading('Create')
  assert.equal(await p.getByLabel('Title').inputValue(), '')
  await visit('History')
  assert.equal(await p.locator('.record .published').count(), 2)
  assert.equal(await p.getByText('Draft deleted', { exact: true }).count(), 1)
  await p.setViewportSize({ width: 1200, height: 930 })
  await visit('Create')
  await p.getByLabel('Title').fill('Not saved yet')
  const goodbye = p.getByRole('dialog', { name: 'Sign out' })
  await fromProfile('Sign out')
  await goodbye.getByText(/unsaved changes/).waitFor()
  await click('Stay signed in')
  assert.equal(await p.getByLabel('Title').inputValue(), 'Not saved yet')
  const leave = async () => {
    await fromProfile('Sign out')
    await goodbye.getByRole('button', { name: 'Sign out' }).click()
  }
  await p.route('**/api/auth/sign-out', (route) => route.abort(), { times: 1 })
  await leave()
  await p.getByText(/Can’t reach PostDrop/).waitFor()
  assert.equal(await p.getByLabel('Title').inputValue(), 'Not saved yet')
  // Other tabs go home too, without claiming that the session ran out.
  const other = await p.context().newPage()
  await other.goto('http://localhost:5173')
  await other.getByRole('heading', { name: 'Create', level: 1 }).waitFor()
  await leave()
  await home(other)
  assert.equal(new URL(other.url()).pathname, '/')
  await other.close()
  await signInAgain()
  assert.equal(await p.getByRole('alert').count(), 0)
  await google()
  await heading('Create')
  // The same when a tab only finds out from its next request.
  await p.waitForLoadState('networkidle')
  await p.context().clearCookies()
  await p.evaluate(() => localStorage.setItem('postdrop-session', 'ended x'))
  await show()
  await signInAgain()
  await google()
  await heading('Create')
  // Problems stay visible until they're over. A hidden tab asks for nothing.
  await p.waitForLoadState('networkidle')
  let asked = 0
  await p.route('**/api/jobs', (route) => {
    asked++
    return route.abort()
  })
  await show(true)
  assert.equal(asked, 0)
  const lost = p.getByRole('status').getByText(/Can’t reach PostDrop/)
  // One lost request is tried again without a word, and not twice at a time.
  await show()
  await show()
  await p.waitForTimeout(1000)
  assert.equal(asked, 1)
  assert.equal(await lost.count(), 0)
  await lost.waitFor({ timeout: 20000 })
  assert.equal(asked, 4)
  await p.unroute('**/api/jobs')
  await show()
  await lost.waitFor({ state: 'detached' })
  // The session ends elsewhere, as on expiry, without losing any work.
  await p.getByLabel('Title').fill('Kept')
  await p.context().clearCookies()
  await show()
  await p.getByText(/Your session ended/).waitFor()
  await google()
  await p.getByText('Your unsaved changes are back.').waitFor()
  assert.equal(await p.getByLabel('Title').inputValue(), 'Kept')
  await click('New post')
  await p.getByRole('dialog').getByText(/It isn’t saved as a draft/).waitFor()
  await click('Start new post')
  await heading('Create')
  assert.equal(await p.getByLabel('Title').inputValue(), '')
  await p.goto('http://localhost:5173/?connection=personal#connections')
  await p.getByText(/personal Instagram account/).waitFor()
  assert.equal(new URL(p.url()).search, '')
  await p.reload()
  await heading('Connected accounts')
  assert.equal(await p.getByText(/personal Instagram account/).count(), 0)
  await visit('Create')
  await p.setViewportSize({ width: 375, height: 800 })
  // It's always asked, also with nothing to lose.
  await fromProfile('Sign out')
  await goodbye.getByText(/what’s scheduled still goes out/).waitFor()
  await click('Stay signed in')
  await heading('Create')
  await leave()
  await signInAgain()
  await google()
  await heading('Create')
  await visit('History')
  await p.locator('.record .published').nth(1).waitFor()
  await fromProfile('Your account')
  // Hide email covers this page too.
  const address = p.locator('.studio dd').getByText(/@example.org/)
  await address.waitFor()
  await fromProfile('Hide email')
  await address.waitFor({ state: 'detached' })
  await p.locator('.studio dd').getByRole('img', { name: 'Email hidden' }).waitFor()
  await p.keyboard.press('Escape')
  await click('Delete account')
  const remove = p.getByRole('dialog')
  const confirm = remove.getByRole('button', { name: 'Delete account' })
  assert.equal(await confirm.isEnabled(), false)
  await click('Keep account')
  await click('Delete account')
  await remove.getByRole('textbox').fill('delete')
  assert.equal(
    await p.evaluate(() => document.body.scrollWidth - innerWidth),
    0,
  )
  if (process.env.SCREENSHOT_DELETE)
    await p.screenshot({ path: process.env.SCREENSHOT_DELETE })
  await confirm.click()
  await p.getByRole('heading', { name: /One upload/ }).waitFor()
  assert.equal(
    await p.evaluate(() => fetch('/api/me').then((r) => r.status)),
    401,
  )
  assert.deepEqual(errors, [])
  console.log(
    'Chrome demo passed, including interrupted multipart resume and retry',
  )
} catch (e) {
  // The page can be gone too, which mustn't hide what went wrong first.
  console.error(e)
  console.log(await p.locator('body').innerText().catch(String))
  throw e
} finally {
  await b.close()
}
