// Changes where and when a scheduled post goes, in Chrome against the running
// server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createUser, signIn } from '../../api/test/identity.mjs'
import { dropdown, pick, posting } from './pick.mjs'

const video = execFileSync(
  'ffmpeg',
  '-loglevel error -f lavfi -i color=c=red:s=180x320:r=30 -t 4 -c:v libx264 -movflags frag_keyframe+empty_moov -f mp4 pipe:1'.split(
    ' ',
  ),
)
const url = 'http://localhost:5173/'
const b = await chromium.launch({ channel: 'chrome' })
const context = await b.newContext({
  serviceWorkers: 'block',
  viewport: { width: 1300, height: 900 },
  locale: 'en-GB',
})
const p = await context.newPage()
p.setDefaultTimeout(8000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const button = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const said = (text) => p.getByRole('status').getByText(text).waitFor()
const visit = async (view) => {
  await p
    .getByRole('navigation', { name: 'Studio' })
    .getByRole('link', { name: new RegExp('^' + view + '(,|$)') })
    .click()
  await p.waitForFunction((v) => document.title === v + ' • PostDrop', view)
}
const dialog = p.getByRole('dialog')
const start = dialog.locator('input[type=datetime-local]')
const shot = async (name) => {
  if (!process.env.SCREENSHOT_SCHEDULE) return
  if (await p.locator('.publishing').isVisible() && !(await dialog.count()))
    await p.locator('.publishing').scrollIntoViewIfNeeded()
  await p.screenshot({ path: `${process.env.SCREENSHOT_SCHEDULE}${name}.png` })
}
const [ig, yt, second] = ['@sample.creator', 'Sample channel', 'Sample channel 2']
const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv')
const ticks = (changes) =>
  posting(p, 'YouTube', async (list) => {
    for (const [name, on] of changes)
      await list.getByRole('checkbox', { name, exact: true }).setChecked(on)
  })
// Every account's state and time, in this clock.
const jobs = async () =>
  Object.fromEntries(
    (await p.evaluate(() => fetch('/api/jobs').then((r) => r.json()))).map((j) => [
      j.label.trim(),
      j.status +
        (j.status === 'scheduled'
          ? ' ' + new Date(j.due).toLocaleString('sv').slice(0, 16).replace(' ', 'T')
          : ''),
    ]),
  )
const row = (name) =>
  p.locator('.publishing .list > div').filter({
    has: p.locator('b').getByText(name, { exact: true }),
  })
const fits = async () =>
  assert.equal(await p.evaluate(() => document.body.scrollWidth - innerWidth), 0)

try {
  await context.addCookies([{ ...signIn(createUser()), url }])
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
  await visit('Create')
  await ticks([[second, true]])
  await p.getByLabel('Title').fill('Wrong channel')
  await pick(dropdown(p, 'Visibility'), 'Public')
  await pick(dropdown(p, 'Made for kids?'), 'No')
  await p
    .locator('.prompt input[type=file]')
    .setInputFiles({ name: 'a.mp4', mimeType: 'video/mp4', buffer: video })
  await p.locator('.publishing').waitFor({ timeout: 15000 })
  await p.getByText('2 accounts selected').waitFor()
  await click('Schedule')
  const eleven = day(3) + 'T11:00'
  await start.fill(eleven)
  await click('Confirm')
  await said('Scheduled for 2 accounts.')

  // The other channel was meant. Saving alone says that nothing moved yet.
  await ticks([[second, false], [yt, true]])
  await row(second).getByText(/Not selected above, but still scheduled/).waitFor()
  await row(yt).getByText(/^Not scheduled yet. Takes over/).waitFor()
  await shot('changed')
  await click('Save draft')
  await said(/What’s scheduled hasn’t changed yet/)
  assert.deepEqual(await jobs(), {
    [ig]: 'scheduled ' + eleven,
    [second]: 'scheduled ' + eleven,
  })
  // The other pages say so too.
  await visit('Scheduled')
  await p.getByText('Taken out of the draft, but still scheduled here').waitFor()
  await visit('Create')
  await p.setViewportSize({ width: 375, height: 800 })
  await fits()
  await shot('changed-phone')
  await p.setViewportSize({ width: 1300, height: 900 })
  // One step moves it, with its time.
  await click('Update schedule')
  await dialog.getByText('Instead of ' + second).waitFor()
  await shot('confirm')
  await click('Confirm')
  await said('Schedule updated.')
  assert.deepEqual(await jobs(), {
    [ig]: 'scheduled ' + eleven,
    [yt]: 'scheduled ' + eleven,
    [second]: 'canceled',
  })
  // The wrong channel is no longer part of this post.
  assert.equal(await row(second).count(), 0)
  assert.equal(await button('Update schedule').count(), 0)
  await shot('moved')

  // And back again, along with a new text for the other account.
  await ticks([[yt, false], [second, true]])
  await p.getByRole('textbox', { name: 'Caption' }).fill('New words')
  await click('Update schedule')
  await dialog.getByText('New words').waitFor()
  await dialog.getByText('Instead of ' + yt).waitFor()
  await click('Confirm')
  await said('Schedule updated.')
  assert.deepEqual(await jobs(), {
    [ig]: 'scheduled ' + eleven,
    [yt]: 'canceled',
    [second]: 'scheduled ' + eleven,
  })

  // Unticking who takes over leaves only the end of the old one.
  await ticks([[second, false], [yt, true]])
  await p.getByLabel('Include ' + yt).uncheck()
  await click('Update schedule')
  await dialog.getByText('Its schedule is canceled. Nothing is posted here.').waitFor()
  await click('Confirm')
  await said('Schedule updated.')
  assert.equal((await jobs())[second], 'canceled')

  // An account that joins later is offered the time of the others.
  await p.getByLabel('Include ' + yt).check()
  await click('Schedule')
  assert.equal(await start.inputValue(), eleven)
  await dialog.getByText('The same time as what’s already scheduled.').waitFor()
  await click('Confirm')
  await said('Scheduled for 1 account.')

  // A new time for one account can be for the others too.
  await click('Change time for ' + ig)
  await dialog.getByLabel('Also move 1 account planned for the same time').check()
  await start.fill(day(4) + 'T12:00')
  await shot('together')
  await click('Confirm')
  await said('Scheduled for 2 accounts.')
  assert.deepEqual(await jobs(), {
    [ig]: 'scheduled ' + day(4) + 'T12:00',
    [yt]: 'scheduled ' + day(4) + 'T12:00',
    [second]: 'canceled',
  })

  // What was confirmed can move while the draft isn't ready, without its text.
  await p.getByLabel('Title').fill('')
  await click('Change time for ' + yt)
  await dialog.getByText('The text, cover and video stay as you confirmed them.').waitFor()
  await start.fill(day(5) + 'T13:00')
  await click('Confirm')
  await said('Scheduled for 1 account.')
  assert.equal((await jobs())[yt], 'scheduled ' + day(5) + 'T13:00')
  assert.equal(await p.getByLabel('Title').inputValue(), '')

  // Nothing is given up while the account that should take over isn't ready.
  await ticks([[yt, false], [second, true]])
  await row(yt).getByText(/Cancel it here/).waitFor()
  assert.equal(await button('Update schedule').count(), 0)
  await p.getByLabel('Title').fill('Right channel')
  await click('Update schedule')
  await dialog.getByText('Instead of ' + yt).waitFor()
  // It was canceled in another tab meanwhile, so nothing goes out.
  await p.evaluate(async (label) => {
    const list = await (await fetch('/api/jobs')).json()
    const { id, version } = list.find((j) => j.label.trim() === label)
    await fetch('/api/jobs/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel', version }),
    })
  }, yt)
  await click('Confirm')
  await p.getByText(/This post has changed meanwhile/).waitFor()
  assert.deepEqual(await jobs(), {
    [ig]: 'scheduled ' + day(4) + 'T12:00',
    [yt]: 'canceled',
    [second]: 'canceled',
  })
  await fits()

  // A scheduled post can be deleted from the list, once that's confirmed.
  await p.getByLabel('Include ' + second).check()
  await click('Schedule')
  await start.fill(day(4) + 'T12:00')
  await click('Confirm')
  await said('Scheduled for 1 account.')
  await visit('Scheduled')
  const records = p.locator('.record')
  assert.equal(await records.count(), 2)
  assert.equal(await p.getByRole('button', { name: 'Attempts' }).count(), 0)
  const remove = async (account) => {
    await p.getByRole('button', { name: new RegExp(`^Options for .*, ${account}$`) }).click()
    await p.getByRole('menuitem', { name: 'Delete' }).click()
  }
  await p.getByRole('button', { name: /^Options for .*, Sample channel 2$/ }).click()
  await shot('menu')
  await p.getByRole('menuitem', { name: 'Delete' }).click()
  await dialog.getByText(/It stays scheduled for 1 other account/).waitFor()
  await click('Keep it')
  assert.equal(await records.count(), 2)
  await remove(second)
  await click('Delete')
  await said(/^Scheduled post deleted/)
  assert.equal(await records.count(), 1)
  assert.equal((await jobs())[second], 'canceled')
  await p.waitForFunction(() => document.activeElement !== document.body)
  // The last one can take its draft along.
  await p.setViewportSize({ width: 375, height: 800 })
  await fits()
  await remove(ig)
  await dialog.getByLabel(/^Also delete the draft/).check()
  await shot('delete-phone')
  await click('Delete')
  await said('Scheduled post and draft deleted.')
  await p.getByText('Nothing is scheduled').waitFor()
  assert.deepEqual(await p.evaluate(() => fetch('/api/posts').then((r) => r.json())), [])
  assert.deepEqual(errors, [])
  console.log('Rescheduling passed')
} catch (e) {
  await p.screenshot({ path: '/tmp/reschedule-failure.png', fullPage: true })
  throw e
} finally {
  await b.close()
}
