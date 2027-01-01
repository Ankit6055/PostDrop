// Opens every screen with the made-up data in src/worst.ts, which only the
// development server has, and looks for anything that doesn't fit, or that some
// people couldn't read or use.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { barriers } from './axe.mjs'

const server = await createServer({
  server: { port: 5199, strictPort: true },
  logLevel: 'error',
})
await server.listen()
const b = await chromium.launch({ channel: 'chrome' })
const problems = []
// A picture of 16 by 9, the shape most thumbnails have.
const wide = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAFklEQVR4nGP8u5SBJMBCmvJRDTTSAADs6wHExL+xkQAAAABJRU5ErkJggg==',
  'base64',
)
const views = [
  ['chat', 'create', 'calendar', 'month', 'scheduled', 'drafts'],
  ['history', 'analytics', 'statistics', 'connections', 'account'],
]
// With data, these are screens of their own.
const dialogs = ['plan', 'post', 'day', 'confirm', 'reconnect', 'disconnect']
const more = ['proposal', 'memory', 'channel', 'video', 'growth', 'table', 'choice', 'moment', 'switcher', 'cover', ...dialogs]
// Only the worst data has a connection to confirm, a post on its way, text for
// one account, and accounts to choose from in the composer.
const most = [...more, 'connect', 'progress', 'thumbnail', 'reels', 'shorts']
// What differs when only some accounts are shown.
const scoped = ['create', 'scheduled', 'drafts', 'connections', 'switcher']
// Where to begin for the ones that have no address.
const on = {
  proposal: 'chat',
  memory: 'chat',
  create: 'drafts',
  month: 'calendar',
  plan: 'calendar',
  moment: 'calendar',
  post: 'calendar',
  day: 'calendar',
  statistics: 'analytics',
  channel: 'analytics',
  video: 'analytics',
  // One post on Instagram.
  growth: 'analytics',
  table: 'analytics',
  choice: 'analytics',
  switcher: 'scheduled',
  confirm: 'drafts',
  progress: 'drafts',
  cover: 'drafts',
  thumbnail: 'drafts',
  reels: 'drafts',
  shorts: 'drafts',
  connect: 'connections',
  reconnect: 'connections',
  disconnect: 'connections',
}
async function sweep(views, state, { large = false, only } = {}) {
  // Times with AM and PM take more room, and those without have more zeros.
  const p = await b.newPage({ locale: state === 'demo' ? 'en-GB' : 'en-US' })
  p.setDefaultTimeout(15000)
  // Loading is only slow on a busy computer, and not what this looks at.
  p.setDefaultNavigationTimeout(30000)
  p.on('pageerror', (e) => problems.push(`${state}: ${e.message}`))
  // The made-up video doesn't exist, and there's no API to ask.
  await p.route('**/api/media/**', (route) => route.fulfill({ status: 404 }))
  await p.route('**/api/media/wide', (route) =>
    route.fulfill({ contentType: 'image/png', body: wide }),
  )
  const open = (view) =>
    p.goto(`http://localhost:5199/?data=${state}#${view}`)
  const press = (name) =>
    p.getByRole('button', { name, exact: true }).first().click()
  if (only) {
    await open('scheduled')
    await press(/^Accounts shown/)
    await press(only)
  }
  for (const view of views) {
    // The list of a day is for phones.
    await p.setViewportSize({ width: view === 'day' ? 375 : 1280, height: 900 })
    // Only a new page closes the last dialog.
    if (most.includes(view)) await p.goto('about:blank')
    // Without drafts, there's nothing to open but the upload.
    await open(state === 'empty' && view === 'create' ? view : (on[view] ?? view))
    await p.locator('.studio').waitFor()
    if (view === 'proposal') {
      await p.getByRole('textbox', { name: 'Message' }).fill('Post it '.repeat(40))
      await p.getByRole('textbox', { name: 'Message' }).press('Enter')
      await p.locator('.plan').waitFor()
    }
    if (view === 'memory') await press(/^Memory/)
    if (view === 'month' || view === 'day') await press('Month')
    if (view === 'day') await press(/\d posts?$/)
    if (view === 'plan' || view === 'moment') {
      await press('Next week')
      await press(/^Add a post on /)
    }
    if (view === 'post') {
      // The one that goes to the most accounts, in this week or the next.
      const busiest = /, (6|2) accounts$/
      await p.locator('.chip, .nothing').first().waitFor()
      if (!(await p.getByRole('button', { name: busiest }).count()))
        await press('Next week')
      await press(busiest)
    }
    // Numbers arrive a moment after the page does.
    if (
      view === 'analytics' &&
      !['empty', 'one', 'slow', 'numbers'].includes(state)
    )
      await p.locator('.channel-row dl').first().waitFor()
    // Each account has its picture, in the list and once it's opened.
    if (view === 'analytics' && state === 'demo')
      await p.locator('.channel-row .mark img').nth(1).waitFor()
    if (
      on[view] === 'analytics' &&
      view !== 'choice' &&
      view + state !== 'analyticsnumbers' &&
      !['empty', 'slow'].includes(state)
    ) {
      const group = ['statistics', 'growth'].includes(view) ? 'Instagram' : 'YouTube'
      if (state !== 'one') {
        await p.getByLabel('Account', { exact: true }).click()
        const names = p.getByRole('group', { name: group })
        await names.getByRole('option').first().click()
      }
      if (state === 'numbers') await p.locator('.loading').first().waitFor()
      else await p.locator('.about').first().waitFor()
      if (state === 'demo' && !['video', 'growth'].includes(view))
        await p.locator('.channel-head .mark img').waitFor()
      if (state === 'numbers') {
        // There's no chart to look at yet.
      } else if (view === 'table') await press('Table')
      else if (view === 'video') {
        await p.getByRole('button', { name: /^Details of / }).last().click()
        // With everything it can show.
        await press('Reply')
        await press('Show the ones it has')
        await p.locator('.video .chart').first().press('End')
        await p.locator('.tip').first().waitFor()
        await p.locator('.comments textarea').waitFor()
        await p.getByText(/made by YouTube/).first().waitFor()
      }
      else if (view === 'growth') {
        await p.getByRole('button', { name: /^Details of / }).last().click()
        await p.locator('.video .chart').press('End')
        await p.locator('.tip').waitFor()
      } else {
        // Everything that is asked for apart is there too.
        if (group === 'Instagram' && !['one', 'empty'].includes(state))
          await Promise.all(
            ['.stories', '.online', '.newest'].map((x) => p.locator(x).first().waitFor()),
          )
        // With the numbers of its last day.
        await p.locator('.chart svg').waitFor()
        await p.locator('.chart').press('End')
        await p.locator('.tip').waitFor()
      }
    }
    if (on[view] === 'drafts' && state !== 'empty') {
      const rows = p.locator('.row')
      // The last one is ready to go out.
      await (view === 'confirm' ? rows.last() : rows.first()).click()
      await p.locator('.publishing').waitFor()
      // One image is gone. The other brings every note an image can have.
      if (state === 'worst')
        await p.getByRole('button', { name: 'Change cover, can’t be shown' }).waitFor()
      if (view === 'cover') await press(/^(Choose|Change) cover/)
      if (view === 'reels' || view === 'shorts') {
        await press(view === 'reels' ? /, Instagram accounts/ : /, YouTube accounts/)
        await p.locator('.picks:visible').waitFor()
      }
      if (view === 'thumbnail') {
        await press('Change thumbnail')
        await p.getByText(/edges are cropped/).waitFor()
        await p.getByText(/may look blurry/).waitFor()
      }
    }
    if (view === 'moment') {
      await press('Choose date and time')
      await p.getByRole('listbox', { name: 'Time' }).waitFor()
    }
    if (view + state === 'analyticsnumbers')
      await p.locator('.channel-row .bone').first().waitFor()
    // Nothing to show yet isn't the same as nothing at all.
    if (state === 'slow') {
      await p.locator('.loading').first().waitFor()
      if (await p.getByText(/^(No |Nothing )/).count())
        problems.push(`${view} looks empty while it loads`)
    }
    if (view === 'choice') {
      await p.getByLabel('Account', { exact: true }).click()
      await p.getByRole('listbox').waitFor()
    }
    if (view === 'switcher') {
      await press(/^Accounts shown/)
      await p.locator('.switcher').waitFor()
    }
    if (only && ['create', 'connections'].includes(view))
      await p.locator('.elsewhere-note:visible').waitFor()
    if (view === 'confirm') await press('Simulate now')
    if (view === 'progress') {
      await press(/^Show progress for Christopher/)
      await p.getByRole('progressbar').waitFor()
    }
    if ((on[view] ?? view) === 'connections' && state === 'worst') {
      await p.getByRole('dialog').waitFor()
      if (view !== 'connect') await p.keyboard.press('Escape')
    }
    if (view === 'reconnect' || view === 'disconnect') {
      await press(/^Options for /)
      await p.getByRole('menuitem', { name: new RegExp('^' + view, 'i') }).click()
    }
    if ([...dialogs, 'cover', 'thumbnail'].includes(view)) await p.getByRole('dialog').waitFor()
    if (large)
      await p.evaluate(() => (document.documentElement.style.fontSize = '32px'))
    // Doubled text on the narrowest phones isn't a real combination.
    // The last ones are small phones, one with the browser's bars in view, a
    // folded one, and phones on their side.
    const sizes = [[2560], [1280], [961], [800], [741], [740], [375]]
    if (!large) sizes.push([320, 568], [375, 553], [344, 882], [430, 932], [568, 320], [667, 375], [844, 390])
    for (const [width, height = 900] of sizes) {
      await p.setViewportSize({ width, height })
      const found = await p.evaluate(async (large) => {
        // Some screens change shape once the page knows its new width.
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
        const found = new Set()
        const panel = document.querySelector('.view')
        if (
          document.documentElement.scrollWidth > innerWidth ||
          panel.scrollWidth > panel.clientWidth
        )
          found.add('the page scrolls sideways')
        // Beside the sidebar, only the view scrolls, never the page around it.
        if (innerWidth > 740 && document.documentElement.scrollHeight > innerHeight)
          found.add('empty space below the studio')
        // What a dialog asks can be answered without scrolling first.
        for (const el of document.querySelectorAll('dialog[open] .bar:last-child button'))
          if (!large && el.getBoundingClientRect().bottom > innerHeight)
            found.add('below the screen: ' + el.textContent)
        // Enough to read which account it shows.
        const filter = document.querySelector('.view > :not([hidden]) .head [role=combobox]')
        if (!large && filter?.getBoundingClientRect().width < 100)
          found.add('crushed: the account filter')
        for (const el of document.querySelectorAll('.studio *')) {
          if (!el.checkVisibility()) continue
          // The light over a line that's loading passes beyond its ends.
          if (el.closest('svg, .screen, .bone > *')) continue
          // Doubled text makes the table of posts scroll by itself.
          if (large && el.closest('.posts table')) continue
          // The table of days always does, as far as it needs to.
          const scrolls = el.closest('.days') && !el.matches('.days')
          const name = `<${el.localName} class="${el.className}"> ${el.textContent.slice(0, 30)}`
          const box = el.getBoundingClientRect()
          if (!scrolls && (box.right > innerWidth + 1 || box.left < -1))
            found.add('off screen: ' + name)
          if (el.matches('.avatar, .mark') && Math.abs(box.width - box.height) > 1)
            found.add('squashed: ' + name)
          if (el.matches('.status') && box.width > 200)
            found.add('stretched: ' + name)
          // These hide what doesn't fit, so a number could lose its end.
          const tight = '.times td, .event .chip > span, .chip.more'
          const week = el.closest('.hours')?.getBoundingClientRect()
          if (week && box.left < week.left) found.add('cut off: ' + name)
          const chip = el.matches('.event b') && el.parentElement
          if (chip && box.bottom > chip.getBoundingClientRect().bottom)
            found.add('cut in half: ' + name)
          if (!large && el.matches(tight) && el.textContent) {
            const range = document.createRange()
            range.selectNodeContents(el)
            const inner = range.getBoundingClientRect()
            if (inner.right > box.right + 1 || inner.left < box.left - 1)
              found.add('cut off: ' + name)
          }
          // Nothing sticks out of its own card, dialog or popover either, unless
          // it is in something that scrolls. A popover floats above the rest.
          const card = el.closest('.card, .panel, dialog, [popover]')
          let up = el.parentElement
          while (card && card !== up && card.contains(up)) {
            if (getComputedStyle(up).overflowX !== 'visible') break
            up = up.parentElement
          }
          if (up === card && box.right > card.getBoundingClientRect().right + 1)
            found.add('sticks out: ' + name)
          const lines = document.createRange()
          lines.selectNodeContents(el)
          if (el.matches('.days td') && lines.getClientRects().length > 1)
            found.add('on two lines: ' + name)
          if (
            el.matches('.post-cards dt, .secondary, .primary') &&
            el.scrollWidth > el.clientWidth
          )
            found.add('cut short: ' + name)
          if (el.matches('.option')) {
            const before = el.previousElementSibling?.getBoundingClientRect()
            if (before && box.top < before.bottom - 1)
              found.add('no line of its own: ' + name)
          }
          const text = el.children.length ? '' : el.textContent.trim()
          if (text.length > 5 && box.width < 40 && box.height > 60)
            found.add('one letter per line: ' + name)
        }
        // A label on two lines doesn't push its number below the others.
        for (const row of document.querySelectorAll('.channel-row dl')) {
          const tops = [...row.querySelectorAll('dd')].map((el) => el.getBoundingClientRect().top)
          if (Math.max(...tops) - Math.min(...tops) > 1)
            found.add('numbers out of line: ' + row.textContent)
        }
        // An account's icon is beside the first line of its name.
        for (const icon of document.querySelectorAll('.record .platform')) {
          if (!icon.checkVisibility()) continue
          const name = document.createRange()
          name.selectNodeContents(icon.parentElement.querySelector('bdi'))
          const [line] = name.getClientRects()
          const at = icon.getBoundingClientRect()
          if (Math.abs(at.top + at.height / 2 - line.top - line.height / 2) > 4)
            found.add('adrift: the icon of ' + name.toString())
        }
        // Titles begin at the same side, whatever language they're in.
        for (const title of document.querySelectorAll('article h3[dir]')) {
          if (!title.checkVisibility()) continue
          const text = document.createRange()
          text.selectNodeContents(title)
          if (text.getBoundingClientRect().left > title.getBoundingClientRect().left + 2)
            found.add('at the other side: ' + title.textContent)
        }
        // The sidebar has the same width however large its text is.
        const logo = document.querySelector('.sidebar:not(.narrow) .brand')?.getBoundingClientRect()
        const fold = document.querySelector('.sidebar:not(.narrow) .side-top button')?.getBoundingClientRect()
        if (fold && logo.right > fold.left) found.add('the logo covers the button beside it')
        for (const badge of document.querySelectorAll('.sidebar .badge')) {
          const text = document.createRange()
          text.selectNodeContents(badge)
          if (text.getClientRects().length > 1) found.add('on two lines: the count ' + badge.textContent)
        }
        // What it was before is beside every number of an account, or below all.
        for (const row of large ? [] : document.querySelectorAll('.channel-row dl')) {
          const places = [...row.querySelectorAll('.change')].map(
            (el) => el.offsetTop - el.closest('div').offsetTop > 30,
          )
          if (new Set(places).size > 1) found.add('uneven: ' + row.textContent)
        }
        const text = document.querySelector('.view').innerText
        for (const x of text.match(/(?<![\d.,])\b1 (people|[a-z]{3,}s)\b/g) ?? [])
          found.add('more than one: ' + x)
        return [...found]
      }, large)
      for (const x of found)
        problems.push(`${state}${large ? ', large text' : ''}${only ? ', some accounts' : ''}, ${view} at ${width}px: ${x}`)
      // The two shapes the studio has.
      if (!large && [1280, 375].includes(width))
        for (const x of await barriers(p)) problems.push(`${state}, ${view} at ${width}px: ${x}`)
    }
  }
  await p.close()
}
// From a post back to its day, the focus is where it was in a long list.
async function back() {
  const p = await b.newPage({ viewport: { width: 375, height: 700 } })
  await p.goto('http://localhost:5199/?data=worst#calendar')
  await p.getByRole('button', { name: 'Month', exact: true }).click()
  const day = p.getByRole('button', { name: /, 1\d posts$/ }).first()
  await p.locator('.month').waitFor()
  if (!(await day.count()))
    await p.getByRole('button', { name: 'Next month' }).click()
  await day.click()
  const post = p.getByRole('dialog').locator('.chip').nth(6)
  const name = await post.getAttribute('aria-label')
  await post.click()
  await p.getByRole('dialog', { name: 'Post details' }).waitFor()
  await p.getByRole('button', { name: 'Close', exact: true }).click()
  await post.waitFor()
  const focused = await p.evaluate(() => document.activeElement.ariaLabel)
  if (focused !== name) problems.push(`The focus went to ${focused}`)
  await p.close()
}
// A long file name takes one line until it's clicked, wherever it's listed.
async function names() {
  const p = await b.newPage({ viewport: { width: 375, height: 700 } })
  await p.route('**/api/media/**', (route) => route.fulfill({ status: 404 }))
  for (const view of ['drafts', 'history']) {
    await p.goto('about:blank')
    await p.goto('http://localhost:5199/?data=worst#' + view)
    if (view === 'drafts') await p.locator('.row').first().click()
    const name = p.locator('.file-name:visible').first()
    await name.waitFor()
    const short = await name.innerText()
    const height = async () => (await name.boundingBox()).height
    const line = await height()
    if (line > 30) problems.push(`A file name wraps in ${view}`)
    await name.click()
    if (!(await name.innerText()).endsWith('_export-for-instagram.mov') || (await height()) <= line)
      problems.push(`A file name can’t be read in ${view}`)
    await name.press('Enter')
    if ((await name.innerText()) !== short)
      problems.push(`A file name stays open in ${view}`)
  }
  await p.close()
}
// An account in Analytics lights up under a mouse, but not after a touch.
async function touched() {
  for (const hasTouch of [false, true]) {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch,
      isMobile: hasTouch,
    })
    await p.goto('http://localhost:5199/?data=demo#analytics')
    const row = p.locator('.channel-row').first()
    await row.locator('dl').waitFor()
    const color = () => row.evaluate((el) => getComputedStyle(el).backgroundColor)
    const before = await color()
    await row.hover()
    const lit = (await color()) !== before
    if (lit === hasTouch)
      problems.push(`An account ${hasTouch ? 'stays lit after a touch' : 'doesn’t light up under a mouse'}`)
    await p.close()
  }
}
// What a dialog or a page focuses by itself has a ring only for the keyboard,
// even in browsers that show one after a tap, and a tap leaves nothing lit.
async function unlit() {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(15000)
  await p.goto('http://localhost:5199/?data=demo#calendar')
  const press = (name) => p.getByRole('button', { name, exact: true }).first().tap()
  await press('Month')
  const next = p.getByRole('button', { name: 'Next month', exact: true })
  const image = () => next.evaluate((el) => getComputedStyle(el).backgroundImage)
  const before = await image()
  await next.hover()
  if ((await image()) !== before) problems.push('A button stays lit after a touch')
  await press(/\d posts?$/)
  const dialog = p.getByRole('dialog', { name: 'Posts on this day' })
  await dialog.waitFor()
  if (!(await dialog.evaluate((el) => el === document.activeElement)))
    problems.push('Something in a dialog is selected as it opens')
  const ring = () =>
    dialog.getByRole('button', { name: 'Close', exact: true }).evaluate((el) => {
      el.focus({ focusVisible: true })
      return [el.matches(':focus-visible'), getComputedStyle(el).outlineStyle].join()
    })
  const tapped = await ring()
  if (tapped !== 'true,none') problems.push(`After a tap, Close has ${tapped}`)
  await p.keyboard.press('Tab')
  const typed = await ring()
  if (typed !== 'true,solid') problems.push(`After Tab, Close has ${typed}`)
  await p.close()
}
// On a low screen, every theme can be chosen without scrolling first.
async function themes() {
  const p = await b.newPage()
  for (const [width, height] of [[320, 480], [390, 561], [568, 320], [740, 560], [667, 375], [390, 844], [844, 390]]) {
    await p.setViewportSize({ width, height })
    await p.goto('about:blank')
    await p.goto('http://localhost:5199/?data=demo#drafts')
    await p.getByRole('button', { name: /Profile$/ }).click()
    await p.getByRole('button', { name: 'Theme', exact: true }).click()
    const box = await p.locator('.theme-menu').boundingBox()
    if (box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height)
      problems.push(`The themes are off the screen at ${width}x${height}`)
  }
  await p.close()
}
// Scrolled to its end, no screen has anything left behind the tab bar of a phone.
async function ends(state) {
  const p = await b.newPage()
  await p.route('**/api/media/**', (route) => route.fulfill({ status: 404 }))
  for (const view of ['chat', 'create', 'calendar', 'month', 'scheduled', 'drafts', 'analytics', 'history', 'connections', 'account'])
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [667, 375]]) {
      await p.setViewportSize({ width, height })
      await p.goto('about:blank')
      await p.goto(`http://localhost:5199/?data=${state}#${on[view] === 'calendar' ? 'calendar' : view}`)
      await p.locator('.view > :not([hidden]) h1').waitFor({ state: 'attached' })
      if (view === 'month') await p.getByRole('button', { name: 'Month', exact: true }).click()
      await p.waitForTimeout(300)
      const hidden = await p.evaluate(async () => {
        scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
        await new Promise(requestAnimationFrame)
        const bar = document.querySelector('nav[aria-label=Studio]').getBoundingClientRect().top
        const parts = [...document.querySelector('.view > section:not([hidden])').children]
        const end = Math.max(...parts.filter((el) => el.checkVisibility() && !el.matches('dialog')).map((el) => el.getBoundingClientRect().bottom))
        return Math.round(end - bar)
      })
      if (hidden > 0)
        problems.push(`${state}, ${view} at ${width}x${height}: its last ${hidden}px stay behind the tab bar`)
    }
  await p.close()
}
// Both apps name an account by its username only, not by its title.
async function usernames() {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
  await p.route('**/api/media/**', (route) => route.fulfill({ status: 404 }))
  await p.goto('http://localhost:5199/?data=demo#drafts')
  await p.locator('.row').first().click()
  const look = p.getByLabel('Preview as', { exact: true })
  for (const [format, name] of [
    ['YouTube Short', '@janetravels'],
    ['Instagram Reel', 'jane.travels'],
  ]) {
    await look.click()
    await p.getByRole('option', { name: format }).click()
    await p.locator('.phone b').getByText(name, { exact: true }).waitFor()
  }
  await p.close()
}
async function outside(path) {
  const p = await b.newPage()
  await p.route('http://localhost:5199/api/**', (route) =>
    route.fulfill({ json: null }),
  )
  await p.goto('http://localhost:5199' + path)
  await p.locator('h1').waitFor()
  for (const size of ['16px', '32px']) {
    await p.evaluate((x) => (document.documentElement.style.fontSize = x), size)
    for (const [width, height = 800] of [[2560], [1280], [800], [375], [320], [568, 320], [667, 375], [844, 390]]) {
      await p.setViewportSize({ width, height })
      const over = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      )
      if (over > 0)
        problems.push(`${path} at ${width}px with ${size} text: ${over}px too wide`)
      if (size === '16px' && [1280, 375].includes(width))
        for (const x of await barriers(p)) problems.push(`${path} at ${width}px: ${x}`)
    }
  }
  await p.close()
}
try {
  // The first page makes the server prepare every file, which the others share.
  const first = await b.newPage()
  await first.goto('http://localhost:5199/?data=demo')
  await first.locator('.studio').waitFor()
  await first.close()
  await Promise.all([
    back(),
    names(),
    usernames(),
    themes(),
    touched(),
    unlit(),
    ends('demo'),
    ends('worst'),
    outside('/'),
    outside('/sign-in'),
    // One after another, which leaves the computer to the screens below.
    outside('/privacy')
      .then(() => outside('/changelog'))
      .then(() => outside('/guides/instagram-reel-300-mb-limit')),
    ...views.flatMap((list) => [
      ...['demo', 'worst', 'empty', 'one'].map((state) => sweep(list, state)),
      sweep(list, 'worst', { large: true }),
    ]),
    // One with a very short name, so the note names nobody, and one that leaves
    // a single account to name.
    sweep(scoped, 'worst', { only: /^@j/ }),
    sweep(scoped, 'worst', { only: /^@j/, large: true }),
    sweep(scoped, 'demo', { only: /^Jane Travels/ }),
    sweep(['scheduled', 'drafts', 'history', 'connections'], 'slow'),
    sweep(['analytics'], 'slow'),
    sweep(['analytics', 'channel', 'statistics'], 'numbers'),
    sweep(more, 'demo'),
    sweep(most, 'worst'),
    sweep(most, 'worst', { large: true }),
  ])
  assert.deepEqual(problems, [])
  console.log('Worst-case data fits on every screen, and everyone can use it')
} finally {
  await b.close()
  await server.close()
}
