// Chooses which accounts the studio shows, and checks what that does on every
// page and to posts, in Chrome against the running server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createUser, signIn } from '../../api/test/identity.mjs'
import { dropdown, pick, posting } from './pick.mjs'

const video = execFileSync(
  'ffmpeg',
  '-loglevel error -f lavfi -i color=c=blue:s=180x320:r=30 -t 4 -c:v libx264 -movflags frag_keyframe+empty_moov -f mp4 pipe:1'.split(
    ' ',
  ),
)
const tomorrow =
  new Date(Date.now() + 86400000).toLocaleDateString('sv') + 'T09:00'
const url = 'http://localhost:5173/'
const b = await chromium.launch({ channel: 'chrome' })
const errors = []
async function visitor(cookie, locale = 'en-GB', device = {}) {
  const context = await b.newContext({
    viewport: { width: 1300, height: 900 },
    locale,
    ...device,
  })
  context.setDefaultTimeout(8000)
  context.on('weberror', (e) => errors.push(e.error().message))
  await context.addCookies([{ ...cookie, url }])
  return context
}
// What a test does to one tab.
function studio(p) {
  const button = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const visit = async (view) => {
    await p
      .getByRole('navigation', { name: 'Studio' })
      .getByRole('link', { name: new RegExp('^' + view + '(,|$)') })
      .click()
    await p.waitForFunction((v) => document.title === v + ' • PostDrop', view)
  }
  const trigger = p.locator('.switcher-button')
  const panel = p.locator('.switcher')
  // Shows only this account, or whatever else has a name of its own.
  const only = async (name) => {
    await trigger.click()
    const choice = panel.getByRole('button', { name }).first()
    await choice.click()
    // It stays open until it's closed.
    await choice.and(p.locator('[aria-current=true]')).waitFor()
    await p.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
  }
  // Adds accounts to those shown, or takes them out.
  const include = async (...names) => {
    await trigger.click()
    for (const name of names)
      await panel.getByLabel('Include ' + name, { exact: true }).click()
    await p.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
  }
  const shows = (what) =>
    p.locator(`.switcher-button[aria-label^="Accounts shown: ${what}"]`).waitFor()
  const upload = (name) =>
    p.locator('.prompt input[type=file]').setInputFiles({
      name,
      mimeType: 'video/mp4',
      buffer: video,
    })
  const schedule = async () => {
    await click('Schedule')
    await p.locator('dialog input[type=datetime-local]').fill(tomorrow)
    await click('Confirm')
  }
  const ask = (path) =>
    p.evaluate((x) => fetch('/api' + x).then((r) => r.json()), path)
  return {
    p,
    button,
    click,
    visit,
    trigger,
    panel,
    only,
    include,
    shows,
    upload,
    schedule,
    ask,
    // The first line of each is its platform.
    cards: async () =>
      (await p.locator('.channel > .strip > span:first-child').allInnerTexts()).map(
        (x) => x.trim().split('\n')[0],
      ),
    rows: () => p.locator('.publishing .list b').allInnerTexts(),
    said: (text) => p.getByRole('status').getByText(text).waitFor(),
    dialog: p.getByRole('dialog'),
    focused: () =>
      p.evaluate(() => {
        const el = document.activeElement
        return el.getAttribute('aria-label') ?? el.textContent.trim()
      }),
  }
}
const [ig, yt, second] = ['@sample.creator', 'Sample channel', 'Sample channel 2']
async function three({ p, click, button }) {
  await p.goto(url + '#connections')
  for (const [name, account] of [
    ['Connect instagram', ig],
    ['Connect youtube', yt],
    ['Add YouTube account', second],
  ]) {
    await click(name)
    await click('Connect account')
    await button('Options for ' + account).waitFor()
  }
}

// From no account to two, and then through every page with one of them.
async function pages() {
  const context = await visitor(signIn(createUser()))
  const s = studio(await context.newPage())
  const { p, click, visit, only, include, shows, ask } = s
  await p.goto(url + '#connections')
  await click('Connect instagram')
  await click('Connect account')
  await s.button('Options for ' + ig).waitFor()
  // One account leaves nothing to choose.
  assert.equal(await s.trigger.count(), 0)
  await click('Connect youtube')
  await click('Connect account')
  await shows('All accounts')

  // The keyboard goes through it, and back to the button.
  await s.trigger.press('Enter')
  await s.panel.waitFor()
  await p.keyboard.press('Escape')
  await s.panel.waitFor({ state: 'hidden' })
  assert.match(await s.focused(), /^Accounts shown: All accounts/)
  // Leaving it closes it, so it doesn't cover what has the focus.
  await s.trigger.press('Enter')
  await s.panel.waitFor()
  await s.panel.getByLabel('Include ' + yt).focus()
  await p.keyboard.press('Tab')
  await s.panel.waitFor({ state: 'hidden' })
  assert.equal(await s.focused(), 'Create')

  // Only YouTube, on every page.
  await only(yt)
  await shows(yt)
  assert.equal(await p.locator('#connections .card').count(), 1)
  assert.equal(await s.button('Options for ' + ig).count(), 0)
  await visit('Create')
  assert.deepEqual(await s.cards(), ['YouTube Short'])
  await p.getByLabel('Title').fill('Only here')
  await pick(dropdown(p, 'Visibility'), 'Public')
  await pick(dropdown(p, 'Made for kids?'), 'No')
  await s.upload('only.mp4')
  await p.locator('.publishing').waitFor({ timeout: 15000 })
  assert.deepEqual(await s.rows(), [yt])
  await s.schedule()
  await s.said('Scheduled for 1 account.')
  const [post] = await ask('/posts')
  assert.deepEqual([post.draft.instagram, post.draft.youtube], [false, true])
  assert.deepEqual((await ask('/jobs')).map((j) => j.label), [yt])
  // No cover was chosen. Both lists should show a frame of the blue upload.
  for (const [view, selector] of [['Drafts', '.draft'], ['Scheduled', '.record']]) {
    await visit(view)
    await p.waitForFunction((selector) => {
      const canvas = document.querySelector(selector + ' canvas')
      return canvas?.getContext('2d').getImageData(1, 1, 1, 1).data[2] > 220
    }, selector)
  }
  await visit('Analytics')
  await p.getByText('These numbers are made up.').waitFor()
  assert.equal(await p.getByLabel('Account', { exact: true }).count(), 0)

  // The choice is still there after a reload.
  await p.reload()
  await shows(yt)
  await p.getByText('These numbers are made up.').waitFor()

  // Only Instagram: the saved draft makes way, and nothing is said to be empty
  // that isn't.
  await only(ig)
  await visit('Create')
  await p.getByRole('heading', { name: 'Create', exact: true }).waitFor()
  assert.deepEqual(await s.cards(), ['Instagram Reel'])
  await visit('Scheduled')
  await p.getByText('Nothing is scheduled for this account').waitFor()
  await visit('Drafts')
  await p.getByText('No drafts for this account').waitFor()
  await visit('Calendar')
  await p.locator('.calendar').waitFor()
  assert.equal(await p.locator('.calendar .chip').count(), 0)
  await visit('History')
  await p.getByText('No history yet').waitFor()
  await visit('Drafts')
  await click('Show all accounts')
  await shows('All accounts')
  await p.locator('.row').getByText('Only here').waitFor()
  assert.equal(await s.focused(), 'Drafts')

  // A look at another account doesn't change a post that isn't saved.
  await only(ig)
  await visit('Create')
  await p.getByLabel('Caption').fill('Mine #reel')
  await only(yt)
  assert.deepEqual(await s.cards(), ['YouTube Short'])
  await only(ig)
  assert.equal(await p.getByLabel('Caption').inputValue(), 'Mine #reel')
  assert.deepEqual(await s.cards(), ['Instagram Reel'])
  // Emptied again, it's no longer something to lose.
  await p.getByLabel('Caption').fill('')
  await click('New post')
  assert.equal(await s.dialog.count(), 0)

  // An account connected while only some are shown joins them.
  await visit('Accounts')
  await p.locator('.elsewhere-note').waitFor()
  assert.equal(await s.button('Connect youtube').count(), 0)
  await click('Add Instagram account')
  await click('Connect account')
  await shows('Instagram')
  assert.equal(await s.button('Options for ' + yt).count(), 0)
  await visit('Analytics')
  await p.locator('.channel-row dl').nth(1).waitFor()
  assert.equal(await p.locator('.channel-row').count(), 2)
  await dropdown(p, 'Account').getByText('All in view').waitFor()

  // One always stays.
  await only(yt)
  await s.trigger.click()
  assert.ok(await s.panel.getByLabel('Include ' + yt, { exact: true }).isDisabled())
  await s.panel.getByLabel('Include @sample.creator2').click()
  await p.keyboard.press('Escape')
  await shows('@sample.creator2 +1 (Sample channel)')
  // Everything ticked is all accounts, also those that come later.
  await include(ig)
  await shows('All accounts')

  // An account that's gone leaves the choice, and the last one ends it.
  await only('@sample.creator2')
  await visit('Accounts')
  for (const name of ['@sample.creator2', yt]) {
    await click('Options for ' + name)
    await p.getByRole('menuitem', { name: 'Disconnect' }).click()
    await s.dialog.getByRole('button', { name: 'Disconnect' }).click()
    await s.button('Options for ' + name).waitFor({ state: 'detached' })
    if (name !== yt) await shows('All accounts')
  }
  await s.trigger.waitFor({ state: 'detached' })
  assert.equal(await p.locator('.elsewhere-note').count(), 0)
  await visit('Scheduled')
  await p.getByText('Only here').waitFor()
  await context.close()
}

// One channel on both platforms beside another one, and posts that go to more
// accounts than are shown.
async function together() {
  const context = await visitor(signIn(createUser()))
  const s = studio(await context.newPage())
  const { p, click, visit, only, include, shows, ask } = s
  await three(s)
  const { accounts } = await ask('/accounts')
  const id = (label) => accounts.find((a) => a.label === label).id
  await only(ig)
  await include(second)
  await shows('@sample.creator +1 (Sample channel 2)')
  await visit('Analytics')
  await p.locator('.channel-row dl').nth(1).waitFor()
  assert.equal(await p.locator('.channel-row').count(), 2)

  // The composer goes to both without being told, and to nobody else.
  await visit('Create')
  assert.deepEqual(await s.cards(), ['Instagram Reel', 'YouTube Short'])
  assert.equal(await p.getByText(yt, { exact: true }).count(), 0)
  await p.getByLabel('Caption').fill('Both #reel')
  await p.getByLabel('Title').fill('Both')
  await pick(dropdown(p, 'Visibility'), 'Public')
  await pick(dropdown(p, 'Made for kids?'), 'No')
  await s.upload('both.mp4')
  await p.locator('.publishing').waitFor({ timeout: 15000 })
  assert.deepEqual(await s.rows(), [ig, second])
  await click('Save draft')
  await s.said('Draft saved.')
  const [{ draft }] = await ask('/posts')
  assert.deepEqual(
    draft.channels.map((c) => c.id).sort(),
    [id(ig), id(second)].sort(),
  )

  // With one of them hidden, the draft still says where it goes, and nothing is
  // sent there unless it's ticked.
  await only(ig)
  await p.getByText('This post is also for Sample channel 2').waitFor()
  assert.deepEqual(await s.cards(), ['Instagram Reel', 'YouTube Short'])
  assert.deepEqual(await s.rows(), [ig, second])
  await p.getByText('Nothing is sent there unless you tick it.').waitFor()
  const box = (name) => p.locator('.publishing').getByLabel('Include ' + name, { exact: true })
  assert.deepEqual(
    [await box(ig).isChecked(), await box(second).isChecked()],
    [true, false],
  )
  await visit('Drafts')
  await click('Delete Both')
  await s.dialog.getByText('It’s also meant for an account you’re not viewing.').waitFor()
  await click('Keep draft')
  await visit('Create')
  await s.schedule()
  await s.said('Scheduled for 1 account.')
  assert.deepEqual((await ask('/jobs')).map((j) => j.label), [ig])

  // From the hidden account's side, that post is somewhere else.
  await only(second)
  await p.getByText('What’s scheduled there stays as it is.').waitFor()
  await visit('Scheduled')
  await p.getByText('Nothing is scheduled for this account').waitFor()
  await visit('Drafts')
  await click('Delete Both')
  await s.dialog.getByText('Some of those posts are for accounts').waitFor()
  await click('Close')

  // The preview begins with the account that's shown.
  await p.locator('.row').first().click()
  await dropdown(p, 'Preview as').getByText('YouTube Short').waitFor()

  // A failure there is told by the button, and beside the account.
  await box(second).check()
  await click('Simulate now')
  await s.dialog.getByLabel('Simulate a failure on ' + second).check()
  await click('Confirm')
  await s.dialog.getByText('Your post needs attention').waitFor({ timeout: 20000 })
  await click('Done')
  await p.getByRole('link', { name: 'History, 1 to review' }).waitFor({ timeout: 15000 })
  assert.equal(await p.locator('.elsewhere').count(), 0)
  await only(ig)
  await p.locator('.elsewhere').waitFor()
  // It has been sent there already, so there's no box to tick.
  await p.getByText('This post is also for Sample channel 2').waitFor()
  assert.equal(await p.getByText(/is sent there unless/).count(), 0)
  assert.equal(await p.getByRole('link', { name: /^History, / }).count(), 0)
  await s.trigger.click()
  await s.panel.getByText('1 to review').waitFor()
  await p.keyboard.press('Escape')

  // A post without accounts still asks for one, from those shown.
  await only('All YouTube accounts')
  await shows('YouTube')
  await visit('Create')
  await click('New post')
  await click('Start new post')
  assert.deepEqual(await s.cards(), ['YouTube Short'])
  assert.equal(
    await p.getByRole('button', { name: ', YouTube accounts' }).innerText(),
    'Choose accounts',
  )
  await posting(p, 'YouTube', (list) =>
    list.getByLabel(second, { exact: true }).waitFor(),
  )

  // Each tab keeps its own choice. A new one begins with the last.
  const other = studio(await context.newPage())
  await other.p.goto(url + '#drafts')
  await other.shows('YouTube')
  await other.only(yt)
  await other.p.getByText('No drafts for this account').waitFor()
  await p.reload()
  await shows('YouTube')
  await other.p.close()

  // The same on a phone.
  await p.setViewportSize({ width: 375, height: 700 })
  await only(ig)
  await shows(ig)
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    0,
  )
  await context.close()
}

// The accounts picked for one post are there for the next.
async function usual() {
  const context = await visitor(signIn(createUser()))
  const s = studio(await context.newPage())
  const { p, click, visit, ask } = s
  await three(s)
  const goes = p.getByRole('button', { name: ', YouTube accounts' })
  const shows = (text) => goes.getByText(text, { exact: true }).waitFor()
  await visit('Create')
  // A draft that was saved before anything was picked.
  await p.getByLabel('Title').fill('Nowhere yet')
  await s.upload('nowhere.mp4')
  await p.locator('.publishing').waitFor({ timeout: 15000 })
  await click('Save draft')
  await s.said('Draft saved.')
  await click('New post')
  await click('Start new post')
  await shows('Choose accounts')
  await posting(p, 'YouTube', (list) => list.getByLabel(second, { exact: true }).check())
  await shows(second)

  // It's there after a refresh, and isn't a change that could be lost.
  p.once('dialog', (d) => d.accept())
  await p.reload()
  await shows(second)
  await click('New post')
  await p.getByLabel('Title').waitFor()
  assert.equal(await s.dialog.count(), 0)
  await shows(second)

  // Writing may begin before the accounts are known.
  let arrive
  const held = new Promise((resolve) => (arrive = resolve))
  await p.route('**/api/accounts', async (route) => {
    await held
    await route.continue()
  })
  await p.reload()
  await p.getByLabel('Title').fill('Early')
  arrive()
  await shows(second)
  await p.unroute('**/api/accounts')
  assert.equal(await p.getByLabel('Title').inputValue(), 'Early')
  await click('New post')
  await click('Start new post')

  // The older draft gets it too, and saving it writes it down.
  await visit('Drafts')
  await p.locator('.row').first().click()
  await shows(second)
  await click('Save draft')
  await s.said('Draft saved.')
  const { accounts } = await ask('/accounts')
  const [{ draft }] = await ask('/posts')
  assert.deepEqual(
    draft.channels.filter((c) => c.provider === 'youtube').map((c) => c.id),
    [accounts.find((a) => a.label === second).id],
  )
  await context.close()
}

// What was chosen for a post stays, whichever accounts are looked at meanwhile.
async function choices() {
  const context = await visitor(signIn(createUser()))
  const s = studio(await context.newPage())
  const { p, click, visit, only, include, shows, ask } = s
  await three(s)
  const reel = p.getByRole('checkbox', { name: 'Instagram Reel' })
  const to = (name, on) =>
    posting(p, 'YouTube', async (list) => {
      const box = list.getByLabel(name, { exact: true })
      if (on !== undefined) await box.setChecked(on)
      return box.isChecked()
    })

  // Going from one account to another, and adding one, takes a single visit.
  await visit('Accounts')
  await s.trigger.click()
  const ticks = () =>
    s.panel.getByRole('checkbox').evaluateAll((all) => all.map((x) => x.checked))
  const name = (label) => s.panel.getByRole('button', { name: label, exact: true })
  await name(yt).click()
  await shows(yt)
  assert.deepEqual(await ticks(), [false, true, false])
  // The only tick can't be taken out, and doesn't look switched off.
  await s.panel.getByLabel('Include ' + yt, { exact: true }).click({ force: true })
  assert.deepEqual(await ticks(), [false, true, false])
  await name(second).dblclick({ delay: 20 })
  await shows(second)
  assert.deepEqual(await ticks(), [false, false, true])
  await s.panel.getByLabel('Include ' + ig, { exact: true }).click()
  await shows('@sample.creator +1 (Sample channel 2)')
  await name('All accounts').click()
  await shows('All accounts')
  assert.deepEqual(await ticks(), [true, true, true])
  // A press beside it closes it.
  await p.getByRole('heading', { name: 'Connected accounts', exact: true }).click()
  await s.panel.waitFor({ state: 'hidden' })
  assert.equal(await p.title(), 'Accounts • PostDrop')

  // Off stays off when the accounts shown change, also before they're known.
  await only(ig)
  await include(yt)
  await visit('Create')
  // Only the switch changes the destination, even on the empty part of the strip.
  for (const title of ['Instagram Reel', 'YouTube Short']) {
    const strip = p.locator('.channel > .strip').filter({ hasText: title })
    const toggle = strip.getByRole('checkbox', { name: title })
    const heading = strip.getByText(title, { exact: true })
    await heading.click()
    assert.equal(await toggle.isChecked(), true)
    await strip.locator('.platform').click()
    assert.equal(await toggle.isChecked(), true)
    await toggle.click()
    assert.equal(await toggle.isChecked(), false)
    await heading.click()
    assert.equal(await toggle.isChecked(), false)
    await toggle.press('Space')
    assert.equal(await toggle.isChecked(), true)
  }
  await p.locator('.channel > .strip').getByText(ig, { exact: true }).click()
  assert.equal(await reel.isChecked(), true)
  // The accounts are right beside the platform's name, in line on both cards.
  const places = await p.locator('.channel > .strip').evaluateAll((strips) =>
    strips.map((strip) => {
      const [name, accounts] = [...strip.children].map((el) => el.getBoundingClientRect())
      return { gap: accounts.left - name.right, left: accounts.left }
    }),
  )
  assert.equal(places.length, 2)
  for (const { gap, left } of places) {
    assert.ok(gap >= 0 && gap <= 16, `accounts are ${gap}px from the name`)
    assert.equal(left, places[0].left)
  }
  let arrive
  const held = new Promise((resolve) => (arrive = resolve))
  await p.route('**/api/accounts', async (route) => {
    await held
    await route.continue()
  })
  await p.reload()
  await reel.uncheck()
  assert.equal(await reel.isChecked(), false)
  arrive()
  await shows('@sample.creator +1 (Sample channel)')
  await p.unroute('**/api/accounts')
  assert.equal(await reel.isChecked(), false)
  await only(yt)
  await p.getByLabel('Title').fill('Chosen')
  await include(ig)
  assert.equal(await reel.isChecked(), false)
  await include(second)
  await shows('All accounts')
  assert.equal(await reel.isChecked(), false)

  // So do the accounts that were picked, when another is worked on.
  await reel.check()
  await posting(p, 'YouTube', async (list) => {
    await list.getByText('Post to').click()
    assert.equal(await list.isVisible(), true)
    assert.equal(await p.getByRole('checkbox', { name: 'YouTube Short' }).isChecked(), true)
  })
  await to(yt, true)
  await to(second, true)
  await only(yt)
  await p.getByLabel('Title').fill('Chosen well')
  await only('All accounts')
  assert.deepEqual(
    [await reel.isChecked(), await to(yt), await to(second)],
    [true, true, true],
  )

  // Updating a scheduled post leaves the hidden accounts as they were.
  await to(second, false)
  await pick(dropdown(p, 'Visibility'), 'Public')
  await pick(dropdown(p, 'Made for kids?'), 'No')
  await s.upload('chosen.mp4')
  await p.locator('.publishing').waitFor({ timeout: 15000 })
  // LinkedIn has no account here, so its row only leads to connecting one.
  assert.deepEqual(await s.rows(), [ig, yt, 'LinkedIn'])
  await s.schedule()
  await s.said('Scheduled for 2 accounts.')
  await only(yt)
  await p.getByText('What’s scheduled there stays as it is.').waitFor()
  await p.getByLabel('Title').fill('Chosen again')
  await click('Update scheduled post')
  await click('Confirm')
  await s.said('Updated for 1 account.')
  const versions = async () =>
    Object.fromEntries((await ask('/jobs')).map((j) => [j.label, j.version]))
  assert.deepEqual(await versions(), { [ig]: 1, [yt]: 2 })

  // Neither does moving it in the calendar, which says so.
  await visit('Calendar')
  await p.locator('.calendar .chip, .calendar .nothing').first().waitFor()
  if (!(await p.locator('.calendar .chip').count())) await click('Next week')
  await p.locator('.calendar .chip').first().click()
  await click('Change time')
  await s.dialog.getByText('It’s also scheduled for 1 account you’re not viewing.').waitFor()
  await p.locator('dialog input[type=datetime-local]').fill(tomorrow.replace('09:', '10:'))
  await click('Confirm')
  await p.getByRole('status').getByText(/^Moved to/).waitFor()
  assert.deepEqual(await versions(), { [ig]: 1, [yt]: 3 })

  // A tick from when an account was shown doesn't count once it's hidden.
  await only('All accounts')
  await visit('Create')
  await to(second, true)
  const box = p.locator('.publishing').getByLabel('Include ' + second)
  await box.uncheck()
  await box.check()
  await click('Save draft')
  await s.said('Draft saved.')
  assert.equal(await box.isChecked(), true)
  await only(yt)
  assert.equal(await box.isChecked(), false)

  // Taking everything out at once keeps what was written for one account.
  await only('All accounts')
  await posting(p, 'YouTube', () => click('Customize ' + second))
  const own = p.getByRole('group', { name: 'Text for ' + second }).getByLabel('Title')
  await own.fill('Only here')
  const button = p.getByRole('button', { name: ', YouTube accounts' })
  await to(yt, false)
  await to(second, false)
  assert.equal(await button.innerText(), 'Choose accounts')
  await p.getByText('Choose at least one account above.').waitFor()
  await to(second, true)
  assert.equal(await own.inputValue(), 'Only here')
  await click('Use shared text for ' + second)
  assert.match(await s.focused(), /, YouTube accounts$/)
  await context.close()
}

// On a touch screen, a tap beside the menu only closes it.
async function touch() {
  const cookie = signIn(createUser())
  const desk = await visitor(cookie)
  await three(studio(await desk.newPage()))
  await desk.close()
  const context = await visitor(cookie, 'en-GB', {
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    isMobile: true,
  })
  const s = studio(await context.newPage())
  const { p, trigger, panel, shows } = s
  await p.goto(url + '#connections')
  await trigger.tap()
  await panel.getByRole('button', { name: second, exact: true }).tap()
  await shows(second)
  await panel.getByRole('button', { name: yt, exact: true }).tap()
  await shows(yt)
  const link = await p
    .getByRole('navigation', { name: 'Studio', includeHidden: true })
    .getByRole('link', { name: 'Create', includeHidden: true })
    .boundingBox()
  await p.touchscreen.tap(link.x + link.width / 2, link.y + link.height / 2)
  await panel.waitFor({ state: 'hidden' })
  assert.equal(await p.title(), 'Accounts • PostDrop')
  await trigger.tap()
  await panel.getByRole('button', { name: 'Done' }).tap()
  await panel.waitFor({ state: 'hidden' })
  await shows(yt)
  await context.close()
}

// Saved drafts make way for other accounts, unless there's work in them, and
// what's hidden can still be reached where it matters.
async function drafts() {
  const context = await visitor(signIn(createUser()))
  const s = studio(await context.newPage())
  const { p, click, visit, only, shows } = s
  await three(s)
  const heading = (name) => p.getByRole('heading', { name, exact: true }).waitFor()
  const badge = (name) => p.getByRole('link', { name, exact: true }).waitFor()
  const save = async (name) => {
    await s.upload(name)
    await p.locator('.publishing').waitFor({ timeout: 15000 })
    await click('Save draft')
    await s.said('Draft saved.')
  }
  await only(ig)
  await visit('Create')
  await save('reel.mp4')
  await heading('Edit draft')
  await only(yt)
  await heading('Create')
  assert.equal(await p.locator('.publishing').count(), 0)
  assert.deepEqual(await s.cards(), ['YouTube Short'])
  await p.getByLabel('Title').fill('Short one')
  await save('short.mp4')
  await badge('Drafts, 1 saved')

  // With changes that aren't saved, it stays.
  await p.getByLabel('Title').fill('Short two')
  await only(ig)
  await p.getByText('This post is also for Sample channel').waitFor()
  await heading('Edit draft')
  assert.equal(await p.getByLabel('Title').inputValue(), 'Short two')
  await badge('Drafts, 1 saved')
  await click('Save draft')
  await s.said('Draft saved.')

  // So does one with a time planned for it. Only drafts for the accounts shown
  // are offered.
  await only(yt)
  await visit('Calendar')
  await click('Next week')
  await p.getByRole('button', { name: /^Add a post on / }).last().click()
  await s.dialog.getByRole('button', { name: 'Short two' }).waitFor()
  assert.equal(await s.dialog.getByRole('button', { name: 'reel.mp4' }).count(), 0)
  await s.dialog.getByRole('button', { name: 'Short two' }).click()
  await p.locator('.planned').waitFor()
  await only(ig)
  await p.getByText('This post is also for Sample channel').waitFor()
  await p.locator('.planned').waitFor()

  // A hidden account that needs its access renewed is shown for that.
  await p.route('**/api/accounts', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    for (const a of json.accounts) if (a.label === yt) a.problem = 'Ended'
    await route.fulfill({ response, json })
  })
  await p.reload()
  await shows(ig)
  await only(yt)
  await visit('Drafts')
  await p.getByRole('button', { name: /^Short two/ }).click()
  await heading('Edit draft')
  await p.getByLabel('Title').fill('Short three')
  await only(ig)
  await click('Reconnect ' + yt)
  await shows('All accounts')
  await s.button('Options for ' + yt).waitFor()
  await p.unroute('**/api/accounts')
  await p.reload()

  // A consent that waits for an answer is there for a hidden platform too.
  await click('Add YouTube account')
  await s.dialog.waitFor()
  await p.keyboard.press('Escape')
  await only(ig)
  await p.getByText('0 of 2 shown').waitFor()
  await click('Finish connecting Sample channel 3')
  await s.dialog.getByRole('button', { name: 'Cancel' }).click()
  await p.getByText('0 of 2 shown').waitFor({ state: 'detached' })

  // The rest of a double click isn't meant for what takes the button's place.
  await s.button('Show all accounts').dblclick({ delay: 20 })
  await shows('All accounts')
  await s.button('Options for ' + yt).waitFor()
  assert.equal(await s.dialog.count(), 0)

  // A whole platform is still named when it has one account left.
  await only('All YouTube accounts')
  await click('Options for ' + second)
  await p.getByRole('menuitem', { name: 'Disconnect' }).click()
  await s.dialog.getByRole('button', { name: 'Disconnect' }).click()
  await s.button('Options for ' + second).waitFor({ state: 'detached' })
  await shows('YouTube')
  await s.trigger.click()
  const whole = s.panel.getByRole('button', { name: 'All YouTube accounts' })
  assert.equal(await whole.getAttribute('aria-current'), 'true')
  await context.close()
}

// More posts than the studio follows, nearly all of them of the other account.
async function crowded() {
  const context = await visitor(signIn(createUser()))
  const p = await context.newPage()
  const s = studio(p)
  await p.goto(url + '#connections')
  await s.click('Connect instagram')
  await s.click('Connect account')
  await s.button('Options for ' + ig).waitFor()
  await s.click('Connect youtube')
  await s.click('Connect account')
  await s.shows('All accounts')
  const { accounts } = await s.ask('/accounts')
  const post = (provider, i) => ({
    id: provider + i,
    post: 'p' + i,
    provider,
    external: accounts.find((a) => a.provider === provider).external,
    label: provider === 'youtube' ? yt : ig,
    status: 'published',
    version: 1,
    due: Date.now() - i * 60000,
    updated: Date.now() - i * 60000,
    title: provider + ' ' + i,
    gone: 0,
  })
  const asked = []
  let fails = true
  await p.route(/\/api\/jobs(\?.*)?$/, (route) => {
    const query = new URL(route.request().url()).searchParams.get('in')
    if (!query)
      return route.fulfill({
        json: Array.from({ length: 500 }, (_, i) => post('instagram', i)),
      })
    asked.push(query)
    if (fails) return route.fulfill({ status: 400, json: { error: 'Not now.' } })
    return route.fulfill({ json: [post('youtube', 900)] })
  })
  await s.only(yt)
  await p.reload()
  await s.visit('History')
  // What didn't load isn't taken for nothing.
  await p.getByText('Some older posts are missing. Not now.').waitFor()
  fails = false
  await p.reload()
  await p.getByText('youtube 900').waitFor()
  assert.equal(await p.getByText(/^instagram \d/).count(), 0)
  const mine = accounts.find((a) => a.provider === 'youtube').id
  assert.deepEqual([...new Set(asked)], [mine])
  await context.close()
}

try {
  await Promise.all([pages(), together(), usual(), choices(), touch(), drafts(), crowded()])
  assert.deepEqual(errors, [])
  console.log('One account, several or all of them, on every page')
} finally {
  await b.close()
}
