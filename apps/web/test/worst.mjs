// Opens every screen with the made-up data in src/worst.ts, which only the
// development server has, and looks for anything that doesn't fit.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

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
  ['create', 'calendar', 'month', 'scheduled', 'drafts'],
  ['history', 'analytics', 'statistics', 'connections', 'account'],
]
async function sweep(views, state, large = false) {
  // Times with AM and PM take more room, and those without have more zeros.
  const p = await b.newPage({ locale: state === 'demo' ? 'en-GB' : 'en-US' })
  p.setDefaultTimeout(6000)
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
  for (const view of views) {
    // A calendar month and one account's statistics are screens of their own.
    await open({ month: 'calendar', statistics: 'analytics' }[view] ?? view)
    await p.locator('.studio').waitFor()
    if (view === 'month')
      await p.getByRole('button', { name: 'Month', exact: true }).click()
    // Numbers arrive a moment after the page does.
    if (view === 'analytics' && !['empty', 'one'].includes(state))
      await p.locator('.channel-row dl').first().waitFor()
    if (view === 'statistics' && state !== 'empty') {
      if (state !== 'one')
        await p.getByLabel('Account', { exact: true }).selectOption({ index: 1 })
      await p.locator('.chart svg').waitFor()
      await p.locator('.about').first().waitFor()
    }
    if (view === 'create' && state !== 'empty') {
      await open('drafts')
      await p.locator('.row').first().click()
      await p.locator('.publishing').waitFor()
      // Their covers bring every note a cover can have.
      if (state === 'worst') {
        await p.getByText('This image can’t be shown.').first().waitFor()
        await p.getByText(/may look blurry/).first().waitFor()
      }
    }
    if (large)
      await p.evaluate(() => (document.documentElement.style.fontSize = '32px'))
    // Doubled text on the narrowest phones isn't a real combination.
    for (const width of [2560, 1280, 961, 800, 741, 740, 375, ...(large ? [] : [320])]) {
      await p.setViewportSize({ width, height: 900 })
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
        for (const el of document.querySelectorAll('.studio *')) {
          if (!el.checkVisibility() || el.closest('svg, .screen')) continue
          // Doubled text makes the table of posts scroll by itself.
          if (large && el.closest('.posts table')) continue
          const name = `<${el.localName} class="${el.className}"> ${el.textContent.slice(0, 30)}`
          const box = el.getBoundingClientRect()
          if (box.right > innerWidth + 1 || box.left < -1)
            found.add('off screen: ' + name)
          if (el.matches('.avatar') && Math.abs(box.width - box.height) > 1)
            found.add('squashed: ' + name)
          if (el.matches('.status') && box.width > 200)
            found.add('stretched: ' + name)
          // These hide what doesn't fit, so a number could lose its end.
          const tight = '.times td, .event .chip > span, .chip.more'
          const week = el.closest('.hours')?.getBoundingClientRect()
          if (week && box.left < week.left) found.add('cut off: ' + name)
          if (!large && el.matches(tight) && el.textContent) {
            const range = document.createRange()
            range.selectNodeContents(el)
            const inner = range.getBoundingClientRect()
            if (inner.right > box.right + 1 || inner.left < box.left - 1)
              found.add('cut off: ' + name)
          }
          const text = el.children.length ? '' : el.textContent.trim()
          if (text.length > 5 && box.width < 40 && box.height > 60)
            found.add('one letter per line: ' + name)
        }
        return [...found]
      }, large)
      for (const x of found)
        problems.push(`${state}${large ? ', large text' : ''}, ${view} at ${width}px: ${x}`)
    }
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
    for (const width of [2560, 1280, 800, 375, 320]) {
      await p.setViewportSize({ width, height: 800 })
      const over = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      )
      if (over > 0)
        problems.push(`${path} at ${width}px with ${size} text: ${over}px too wide`)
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
    outside('/'),
    outside('/sign-in'),
    ...views.flatMap((list) => [
      ...['demo', 'worst', 'empty', 'one'].map((state) => sweep(list, state)),
      sweep(list, 'worst', true),
    ]),
  ])
  assert.deepEqual(problems, [])
  console.log('Worst-case data fits on every screen')
} finally {
  await b.close()
  await server.close()
}
