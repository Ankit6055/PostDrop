// Plans a post from the calendar, moves it, reads the statistics and checks the
// options that each platform has, in Chrome against the running server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createUser, signIn } from '../../api/test/identity.mjs'

const video = execFileSync(
  'ffmpeg',
  '-loglevel error -f lavfi -i color=c=green:s=180x320:r=30 -t 4 -c:v libx264 -movflags frag_keyframe+empty_moov -f mp4 pipe:1'.split(
    ' ',
  ),
)
const url = 'http://localhost:5173/'
const b = await chromium.launch({ channel: 'chrome' })
const context = await b.newContext({
  viewport: { width: 1300, height: 900 },
  locale: 'en-GB',
})
const p = await context.newPage()
p.setDefaultTimeout(6000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (/Content Security Policy/.test(m.text())) errors.push(m.text())
})
const button = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const visit = async (view) => {
  await p
    .getByRole('navigation', { name: 'Studio' })
    .getByRole('link', { name: new RegExp('^' + view + '(,|$)') })
    .click()
  await p.waitForFunction((v) => document.title === v + ' • PostDrop', view)
}
const dialog = p.getByRole('dialog')
const said = (text) => p.getByRole('status').getByText(text).waitFor()
const jobs = () => p.evaluate(() => fetch('/api/jobs').then((r) => r.json()))
const fits = async (where) =>
  assert.equal(
    await p.evaluate(() => document.body.scrollWidth - innerWidth),
    0,
    where,
  )
// The browser and this script share a clock and a time zone.
const tomorrow = new Date()
tomorrow.setDate(tomorrow.getDate() + 1)
const day = tomorrow.toLocaleDateString('en-GB', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
})
// Turns the page of the calendar when the day is on the next one.
const reveal = async (what, next) => {
  await p.locator('.calendar .chip, .calendar .nothing').first().waitFor()
  if (!(await what.count())) await click(next)
}
const field = (hour) =>
  [
    tomorrow.getFullYear(),
    String(tomorrow.getMonth() + 1).padStart(2, '0'),
    String(tomorrow.getDate()).padStart(2, '0'),
  ].join('-') + `T${hour}:00`

try {
  await context.addCookies([{ ...signIn(createUser()), url }])
  await p.goto(url + '#analytics')
  await p.getByText('No accounts yet').waitFor()
  await p.getByRole('link', { name: 'Connect an account' }).click()
  await click('Connect instagram')
  await click('Confirm connection')
  await click('Connect youtube')
  await click('Confirm connection')
  await button('Disconnect Sample channel').waitFor()

  // Options of each platform, kept with the draft.
  await visit('Create')
  await p.locator('.prompt input[type=file]').setInputFiles({
    name: 'trail.mp4',
    mimeType: 'video/mp4',
    buffer: video,
  })
  await p.locator('.publishing').waitFor({ timeout: 15000 })
  await p.getByLabel('Caption').fill('#a '.repeat(31))
  await p.getByText('31 of 30 hashtags').waitFor()
  await p.getByText('Use up to 30 hashtags and 20 mentions').waitFor()
  await p.getByLabel('Caption').fill('Up early #hike')
  await p.getByText('1 of 30 hashtags').waitFor()
  await p.getByLabel('Title').fill('My trail')
  await p.getByLabel('Visibility').selectOption('public')
  await p.getByLabel('Made for kids?').selectOption('general')
  const [reel, short] = [p.locator('.channel').first(), p.locator('.channel').last()]
  await reel.getByText('More options').click()
  const people = reel.getByLabel('Collaborators')
  await people.fill('@Second.Creator, not a name')
  await people.press('Enter')
  await reel.getByText('That isn’t an Instagram username.').waitFor()
  assert.equal(await people.inputValue(), 'not a name')
  await people.fill('')
  await reel.getByText('With @second.creator').waitFor()
  await reel.getByLabel('Label it as made with AI').check()
  await reel.getByLabel(/^Who sees it first/).selectOption('auto')
  assert.equal(await people.isDisabled(), true)
  await reel.getByText(/Trial Reel, shared with everyone if it does well/).waitFor()
  await reel.getByLabel(/^Who sees it first/).selectOption('')
  await short.getByText('More options').click()
  await short.getByLabel('Tags').fill('hiking, long trail, hiking')
  await short.getByLabel('Tags').press('Enter')
  await short.getByText('Tags: hiking, long trail').waitFor()
  await click('Save draft')
  await said('Draft saved.')
  await click('Dismiss message')
  // However long the form is, the preview beside it stays above the buttons.
  await p.locator('.view').evaluate((el) => el.scrollTo(0, el.scrollHeight))
  const [preview, buttons] = await p.evaluate(() =>
    ['.composer aside', '.publishing'].map((x) =>
      document.querySelector(x).getBoundingClientRect().toJSON(),
    ),
  )
  assert.ok(preview.bottom <= buttons.top, 'The preview covers Publishing')
  await click('Simulate now')
  await dialog.getByText('With @second.creator').waitFor()
  await dialog.getByText('Labeled as made with AI').waitFor()
  await dialog.getByText('Tags: hiking, long trail').waitFor()
  await click('Go back')

  // A free day in the calendar, filled with that draft.
  await visit('Calendar')
  const add = button('Add a post on ' + day)
  await reveal(add, 'Next week')
  await add.click()
  assert.equal(await dialog.locator('input').inputValue(), field(18))
  await dialog.locator('input').fill('2020-01-01T10:00')
  await dialog.getByText('Choose a future time.').waitFor()
  assert.equal(await button('My trail').isDisabled(), true)
  await dialog.locator('input').fill(field(16))
  await click('My trail')
  await p.getByRole('heading', { name: 'Edit draft' }).waitFor()
  await p.locator('.planned').getByText(/Planned for/).waitFor()
  await click('Schedule')
  assert.equal(await dialog.locator('input[type=datetime-local]').inputValue(), field(16))
  await dialog.getByRole('group', { name: 'Suggested times' }).waitFor()
  await click('Confirm')
  await said('Scheduled for 2 accounts.')
  assert.equal(await p.locator('.planned').count(), 0)

  // Both accounts are one entry, which moves as one.
  await visit('Calendar')
  const chip = p.getByRole('button', { name: /^My trail, / })
  await reveal(chip, 'Next week')
  assert.equal(await chip.count(), 1)
  const column = p.locator('.day', { has: chip })
  await chip.dragTo(column, { targetPosition: { x: 30, y: 20 * 48 + 3 } })
  await dialog.getByText('Change time?').waitFor()
  assert.equal(await dialog.locator('input').inputValue(), field(20))
  await click('Go back')
  assert.ok((await jobs()).every((j) => new Date(j.due).getHours() === 16))
  await chip.dragTo(column, { targetPosition: { x: 30, y: 20 * 48 + 3 } })
  await click('Confirm')
  await said(/^Moved to /)
  assert.ok((await jobs()).every((j) => new Date(j.due).getHours() === 20))
  await fits('Week')

  // The month does the same with a dialog, for anyone who can't drag.
  await click('Month')
  await p.locator('.month').waitFor()
  await reveal(chip, 'Next month')
  await fits('Month')
  await chip.click()
  await dialog.getByText('@sample.creator').waitFor()
  await click('Change time')
  assert.equal(await button('Confirm').isDisabled(), true)
  await dialog.locator('input').fill(field(21))
  await click('Confirm')
  await said(/^Moved to /)
  await p.reload()
  assert.equal(await button('Month').getAttribute('aria-pressed'), 'true')
  await p.locator('.month').waitFor()
  await reveal(chip, 'Next month')
  await p.getByLabel('Filter by account').selectOption({ label: 'Sample channel' })
  await chip.click()
  await click('Cancel schedule')
  await dialog.getByText(/on 1 account/).waitFor()
  await click('Confirm')
  await said('Schedule canceled.')
  assert.deepEqual(
    (await jobs()).map((j) => j.provider + ' ' + j.status).sort(),
    ['instagram scheduled', 'youtube canceled'],
  )

  // Statistics, side by side and then one account at a time.
  await visit('Analytics')
  await p.locator('.channel-row dl').nth(1).waitFor()
  await p.getByRole('button', { name: /^@sample.creator/ }).click()
  await p.getByText('These numbers are made up.').waitFor()
  await click('90 days')
  await p.getByText('Instagram counts people for up to 30 days').waitFor()
  await p.locator('.tip').waitFor({ state: 'hidden' })
  await p.locator('.chart').focus()
  await p.keyboard.press('End')
  const tip = p.locator('.tip')
  await tip.getByText(/people$/).waitFor()
  const last = await tip.innerText()
  await p.keyboard.press('ArrowLeft')
  assert.notEqual(await tip.innerText(), last)
  await click('Table')
  assert.equal(await p.locator('.days tbody tr').count(), 90)
  await click('30 days')
  await p.waitForFunction(
    () => document.querySelectorAll('.days tbody tr').length === 30,
  )
  await click('90 days')
  await p.getByRole('columnheader', { name: 'Likes' }).getByRole('button').click()
  const likes = await p
    .locator('.posts tbody tr')
    .evaluateAll((rows) => rows.map((r) => r.querySelectorAll('td')[3].title))
  const counts = likes.map((x) => Number(x.replace(/\D/g, '')))
  assert.deepEqual(counts, [...counts].sort((x, y) => y - x))
  assert.equal(await p.getByText(/Show all \d+/).count(), 1)
  await fits('Statistics')
  await p.getByRole('button', { name: /^Plan a post for/ }).click()
  await p.getByRole('heading', { name: 'Create', exact: true }).waitFor()
  await click('Remove time')
  assert.equal(await p.locator('.planned').count(), 0)

  // YouTube's own numbers stay as they are.
  await visit('Analytics')
  await p.getByLabel('Account', { exact: true }).selectOption({ label: 'Sample channel' })
  await p.getByText(/Numbers from YouTube Analytics/).waitFor()
  await p.locator('.tile').getByText(/^Before: /).first().waitFor()
  assert.equal(await p.locator('.change:is(.up, .down), .hit, .times').count(), 0)
  // A failure can be tried again.
  await p.route('**/api/analytics/**', (route) => route.abort())
  await click('7 days')
  await p.getByText(/Can’t reach PostDrop/).first().waitFor()
  await p.unroute('**/api/analytics/**')
  await click('Try again')
  await p.getByText(/Can’t reach PostDrop/).first().waitFor({ state: 'detached' })
  await p.route('**/api/analytics/**', (route) =>
    route.fulfill({
      status: 409,
      json: { error: 'Reconnect it and allow that too.', code: 'statistics' },
    }),
  )
  await p.reload()
  await p.getByText('Reconnect it and allow that too.').first().waitFor()
  await click('Reconnect').catch(() =>
    p.getByRole('button', { name: 'Reconnect' }).first().click(),
  )
  await p.unroute('**/api/analytics/**')
  await p.getByText(/already connected. Renew/).waitFor()

  // On a phone the lists move under Calendar, and the week is a list of days.
  await p.setViewportSize({ width: 375, height: 800 })
  await p.waitForFunction(
    () => document.querySelectorAll('.sidebar nav a').length === 5,
  )
  await visit('Calendar')
  await click('Week')
  await reveal(chip, 'Next week')
  await chip.click()
  await click('Close')
  await fits('Agenda')
  await click('Month')
  const cell = p.getByRole('button', { name: new RegExp('^' + day + ', 1 post') })
  await p.locator('.month').waitFor()
  if (!(await cell.count())) await click('Next month')
  await cell.click()
  await dialog.getByText('My trail').waitFor()
  await click('Close')
  await p
    .getByRole('navigation', { name: 'Calendar and lists' })
    .getByRole('link', { name: /^Scheduled/ })
    .click()
  // Instagram has no titles, so its record is named after the file.
  await p.locator('.record').getByText('trail.mp4').waitFor()
  assert.deepEqual(errors, [])
  console.log('Calendar, statistics and post options passed in Chrome')
} catch (e) {
  console.log(await p.locator('body').innerText())
  throw e
} finally {
  await b.close()
}
