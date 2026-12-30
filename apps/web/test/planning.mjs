// Plans a post from the calendar, moves it, reads the statistics and checks the
// options that each platform has, in Chrome against the running server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createUser, signIn } from '../../api/test/identity.mjs'
import { dropdown, pick } from './pick.mjs'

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
const named = (d) =>
  d.toLocaleDateString('en-GB', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
// The next Wednesday, which always has a free day beside it in its week. The
// browser and this script share a clock and a time zone.
const wednesday = new Date()
do wednesday.setDate(wednesday.getDate() + 1)
while (wednesday.getDay() !== 3)
const thursday = new Date(wednesday)
thursday.setDate(thursday.getDate() + 1)
const day = named(wednesday)
// What has the focus, by its name.
const focused = () =>
  p.evaluate(() => {
    const el = document.activeElement
    return el.getAttribute('aria-label') ?? el.textContent.trim()
  })
// Turns the page of the calendar when the day is on the next one.
const reveal = async (what, next) => {
  await p.locator('.calendar .chip, .calendar .nothing').first().waitFor()
  if (!(await what.count())) await click(next)
}
const field = (hour, d = wednesday) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-') + `T${hour}:00`

try {
  await context.addCookies([{ ...signIn(createUser()), url }])
  await p.goto(url + '#analytics')
  await p.getByText('No accounts yet').waitFor()
  // Drafts that didn't load aren't taken for none, and can be asked for again.
  await p.route(
    '**/api/posts',
    (route) => route.fulfill({ status: 400, json: { error: 'Not now.' } }),
    { times: 1 },
  )
  await p.goto(url + '#drafts')
  await p.reload()
  await p.getByText('This couldn’t be loaded.').waitFor()
  assert.equal(await p.getByText('No drafts yet').count(), 0)
  await click('Try again')
  await p.getByText('No drafts yet').waitFor()
  await click('Dismiss message')
  await visit('Analytics')
  await p.getByRole('link', { name: 'Connect an account' }).click()
  await click('Connect instagram')
  await click('Connect account')
  await click('Connect youtube')
  await click('Connect account')
  await button('Options for Sample channel').waitFor()

  // Options of each platform, kept with the draft.
  await visit('Create')
  await p.locator('.prompt input[type=file]').setInputFiles({
    name: 'trail.mp4',
    mimeType: 'video/mp4',
    buffer: video,
  })
  await p.locator('.publishing').waitFor({ timeout: 15000 })
  await p.getByRole('textbox', { name: 'Caption' }).fill('#a '.repeat(31))
  await p.getByText('31 of 30 hashtags').waitFor()
  await p.getByText('Use up to 30 hashtags and 20 mentions').waitFor()
  await p.getByRole('textbox', { name: 'Caption' }).fill('Up early #hike')
  await p.getByText('1 of 30 hashtags').waitFor()
  await p.getByLabel('Title').fill('My trail')
  await pick(dropdown(p, 'Visibility'), 'Public')
  await pick(dropdown(p, 'Made for kids?'), 'No')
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
  const audience = dropdown(p, 'Who sees it first')
  await pick(
    audience,
    'People who don’t follow you, then everyone if it does well',
  )
  assert.equal(await people.isDisabled(), true)
  await reel.getByText(/Trial Reel, shared with everyone if it does well/).waitFor()
  await pick(audience, 'Everyone')
  await short.getByText('More options').click()
  await short.getByLabel('Tags').fill('hiking, long trail, hiking')
  await short.getByLabel('Tags').press('Enter')
  await short.getByText('Tags: hiking, long trail').waitFor()
  // Pasted together, they still count together.
  const pasted = Array.from({ length: 12 }, (_, i) => i + 'x'.repeat(48))
  await short.getByLabel('Tags').fill(pasted.join())
  await short.getByText(/can have up to 500 characters/).waitFor()
  assert.equal(await short.locator('.word-list > span').count(), 11)
  // The three that are left can be corrected without being added halfway.
  for (let i = 0; i < 40; i++) await p.keyboard.press('Backspace')
  assert.equal(await short.locator('.word-list > span').count(), 11)
  await short.getByLabel('Tags').fill('')
  // Removing one leads to the next, and the last one to the field.
  for (const x of pasted.slice(0, 9)) await button('Remove ' + x).click()
  assert.equal(await focused(), '')
  await button('Remove hiking').click()
  assert.equal(await focused(), 'Remove long trail')
  await short.getByLabel('Tags').fill('hiking,')
  await short.getByText('Tags: long trail, hiking').waitFor()
  // Several go with quick clicks in one place, as each makes room for the next.
  await short.getByLabel('Tags').fill('aaaa,bbbb,cccc,dddd,')
  const cross = await button('Remove aaaa').boundingBox()
  await p.mouse.move(cross.x + cross.width / 2, cross.y + cross.height / 2)
  for (const clickCount of [1, 2, 3]) {
    await p.mouse.down({ clickCount })
    await p.mouse.up({ clickCount })
  }
  await button('Remove dddd').click()
  assert.equal(await short.locator('.word-list > span').count(), 2)
  // A click lands, even if the tag that was being typed moves what it's on.
  const long = 'the view over the whole valley from the highest hut at sunrise'
  await short.getByLabel('Tags').fill(long)
  const altered = short.getByLabel(/altered or made with AI/)
  const place = async () => (await altered.boundingBox()).y
  const before = await place()
  await altered.click()
  assert.ok(await altered.isChecked())
  assert.notEqual(await place(), before)
  await short.getByText('Labeled as altered or synthetic · Tags: ').waitFor()
  await altered.click()
  await button('Remove ' + long).click()
  // A partner only belongs to a promotion, and is a real address.
  const promoted = short.getByLabel(/paid promotion/)
  const partner = short.getByLabel(/^Brand partner/)
  assert.equal(await partner.count(), 0)
  await promoted.check()
  await partner.fill('brand')
  await short.locator('small.error').waitFor()
  await partner.fill('@brand')
  await short.locator('small.error').waitFor({ state: 'detached' })
  await short.getByText(/Labeled as a paid promotion · Brand partner: @brand/).waitFor()
  await promoted.uncheck()
  await promoted.check()
  assert.equal(await partner.inputValue(), '')
  await promoted.uncheck()
  // Neither does a press that turns into a drag lose what was typed.
  await short.getByLabel('Tags').fill('dragged')
  const nav = p.getByRole('navigation', { name: 'Studio' })
  await nav.getByRole('link', { name: /^Drafts/ }).dragTo(nav)
  await button('Remove dragged').click()
  await click('Save draft')
  await said('Draft saved.')
  await click('Dismiss message')
  // However long the form is, the preview stays beside the buttons.
  await p.locator('.view').evaluate((el) => el.scrollTo(0, el.scrollHeight))
  const [preview, buttons] = await p.evaluate(() =>
    ['.composer aside', '.publishing'].map((x) =>
      document.querySelector(x).getBoundingClientRect().toJSON(),
    ),
  )
  assert.ok(preview.left >= buttons.right, 'The preview covers Publishing')
  await click('Simulate now')
  await dialog.getByText('@second.creator', { exact: true }).waitFor()
  await dialog.getByText('Made with AI', { exact: true }).waitFor()
  await dialog.getByText('long trail, hiking', { exact: true }).waitFor()
  // It goes when the browser goes back, instead of blocking the page unseen.
  await p.goBack()
  await p.waitForFunction(() => !document.querySelector('dialog[open]'))
  await visit('Create')

  // A free day in the calendar, filled with that draft.
  await visit('Calendar')
  const add = button('Add a post on ' + day)
  await reveal(add, 'Next week')
  await add.click()
  assert.equal(await dialog.locator('input').inputValue(), field(18))
  // The calendar beside the field sets the day, then the time, and closes by
  // itself. Escape closes it alone.
  const start = p.locator('dialog input[type=datetime-local]')
  const times = p.getByRole('listbox', { name: 'Time' })
  await click('Choose date and time')
  await times.waitFor()
  await p.keyboard.press('Escape')
  await times.waitFor({ state: 'hidden' })
  await click('Choose date and time')
  await p.locator(`[data-slot=calendar-day][data-value="${field(18, thursday).slice(0, 10)}"]`).click()
  assert.equal(await start.inputValue(), field(18, thursday))
  await times.getByRole('option', { name: '16:00' }).click()
  await times.waitFor({ state: 'hidden' })
  assert.equal(await start.inputValue(), field(16, thursday))
  // A double click opens it or closes it, and doesn't go on to what's below.
  const { x, y } = await button('Go back').boundingBox()
  await click('Go back')
  const gone = () => p.locator('section > dialog').waitFor({ state: 'detached' })
  await gone()
  // As fast as a person, since closing takes a moment.
  const slowly = { delay: 40 }
  await p.mouse.dblclick(x + 9, y + 9, slowly)
  await dialog.getByRole('heading', { name: 'Plan a post' }).waitFor()
  await button('Go back').dblclick(slowly)
  await gone()
  // Somewhere else, a second click counts. The first may have been on a button
  // that was still locked.
  await add.hover()
  await p.mouse.down({ clickCount: 2 })
  await p.mouse.up({ clickCount: 2 })
  await dialog.locator('input').fill('2020-01-01T10:00')
  await dialog.getByText('Choose a future time.').waitFor()
  assert.equal(await button('My trail').isDisabled(), true)
  await dialog.locator('input').fill(field(16))
  // A draft that can't be opened says so, with nothing in front of it.
  await p.route('**/api/posts/*', (route) => route.abort())
  await click('My trail')
  await said(/Can’t reach PostDrop/)
  assert.equal(await dialog.count(), 0)
  await p.unroute('**/api/posts/*')
  await click('Dismiss message')
  await add.click()
  await dialog.locator('input').fill(field(16))
  await click('My trail')
  await p.getByRole('heading', { name: 'Edit draft' }).waitFor()
  const planned = p.locator('.planned').getByText(/Planned for/)
  await planned.waitFor()
  await click('Schedule')
  assert.equal(await start.inputValue(), field(16))
  await click('Go back')
  // Without the time, scheduling no longer offers it.
  await click('Remove time')
  assert.equal(await planned.count(), 0)
  assert.equal(await focused(), 'Edit draft')
  await click('Schedule')
  assert.equal(await start.inputValue(), '')
  await click('Go back')
  // The time belongs to this post, and goes along with its unsaved changes.
  const plan = async (choice, hour = 16) => {
    await visit('Calendar')
    await reveal(add, 'Next week')
    await add.click()
    await dialog.locator('input').fill(field(hour))
    await click(choice)
    await planned.waitFor()
  }
  await plan('My trail')
  await click('New post')
  await click('Start new post')
  await p.getByRole('heading', { name: 'Create', exact: true }).waitFor()
  assert.equal(await planned.count(), 0)
  await plan('My trail')
  await p.getByRole('textbox', { name: 'Caption' }).fill('Up earlier #hike')
  // On a phone, a long title is cut short instead of filling the dialog.
  await p.getByLabel('Title').fill('Nine days in the mountains '.repeat(3))
  await visit('Calendar')
  await p.setViewportSize({ width: 375, height: 700 })
  await p.getByRole('button', { name: /^Add a post on / }).last().click()
  const [back, go] = await dialog
    .locator('.bar button')
    .evaluateAll((all) => all.map((el) => el.offsetHeight))
  assert.equal(go, back)
  await click('Go back')
  await p.setViewportSize({ width: 1300, height: 900 })
  await visit('Create')
  await p.getByLabel('Title').fill('My trail')
  await plan('Continue My trail')
  assert.equal(await p.getByRole('textbox', { name: 'Caption' }).inputValue(), 'Up earlier #hike')
  await visit('Drafts')
  await p.locator('.row').first().click()
  await planned.waitFor()
  // Neither does the time get lost when the page loads again by itself, as it
  // does after signing in in another tab.
  await p.evaluate(() =>
    dispatchEvent(new StorageEvent('storage', { key: 'postdrop-session', newValue: '1' })),
  )
  await said('Your unsaved changes are back.')
  await planned.waitFor()
  assert.equal(await p.getByRole('textbox', { name: 'Caption' }).inputValue(), 'Up earlier #hike')
  await click('Schedule')
  assert.equal(await start.inputValue(), field(16))
  await dialog.getByRole('group', { name: 'Suggested times' }).waitFor()
  // Without a connection it says what didn't happen, as far as that's known.
  await p.route('**/api/posts/*', (route) => route.abort(), { times: 1 })
  await click('Confirm')
  await said(/^Can’t reach PostDrop. Nothing was scheduled. Check your connection/)
  await p.route('**/api/jobs', (route) => route.abort())
  await click('Schedule')
  assert.equal(await start.inputValue(), field(16))
  await click('Confirm')
  await said(/this may have gone through. Check its status/)
  await p.unroute('**/api/jobs')
  await click('Schedule')
  await click('Confirm')
  await said('Scheduled for 2 accounts.')
  assert.equal(await p.locator('.planned').count(), 0)
  // Another time stays planned until both accounts have moved to it.
  await p.getByRole('textbox', { name: 'Caption' }).fill('Up late #hike')
  await plan('Continue My trail', 11)
  const moveTo = async (hour, planned) => {
    for (const account of ['@sample.creator', 'Sample channel']) {
      await click('Change time for ' + account)
      if (planned) assert.equal(await start.inputValue(), field(hour))
      else await start.fill(field(hour))
      await click('Confirm')
      await said('Scheduled for 1 account.')
      if (planned && account[0] === '@')
        await p.getByText(/Choose Change time below/).waitFor()
    }
    await p.locator('.planned').waitFor({ state: 'detached' })
  }
  await moveTo(11, true)
  await moveTo(16)

  // Both accounts are one entry, which moves as one.
  await visit('Calendar')
  const chip = p.getByRole('button', { name: /^My trail, / })
  await reveal(chip, 'Next week')
  assert.equal(await chip.count(), 1)
  const column = p.locator('.day', { has: chip })
  // Picked up near its end, since what counts is where it starts.
  const grip = { sourcePosition: { x: 20, y: 34 } }
  const below = (hour) => ({ ...grip, targetPosition: { x: 30, y: hour * 48 + 37 } })
  // Scrolling in the middle of it would end the drag, so all of it is in view.
  await p.locator('.week').evaluate((el) => el.scrollTo(0, 12 * 48))
  await chip.dragTo(column, below(20))
  await dialog.getByText('Change time?').waitFor()
  assert.equal(await dialog.locator('input').inputValue(), field(20))
  await click('Go back')
  assert.ok((await jobs()).every((j) => new Date(j.due).getHours() === 16))
  // Sideways, it keeps its time.
  await chip.dragTo(p.locator('.day').nth(3), below(16))
  assert.equal(await dialog.locator('input').inputValue(), field(16, thursday))
  await click('Go back')
  // Let go outside, nothing stays behind.
  await chip.dragTo(p.getByRole('heading', { name: 'Calendar', exact: true }), grip)
  assert.equal(await p.locator('.aim').count(), 0)
  // One dialog after another, the focus returns to the post.
  await chip.press('Enter')
  await click('Change time')
  await click('Go back')
  assert.match(await focused(), /^My trail, /)
  await chip.dragTo(column, below(20))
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
  await pick(dropdown(p, 'Filter by account'), 'Sample channel')
  await chip.click()
  await click('Cancel schedule')
  await dialog.getByText(/on 1 account/).waitFor()
  await click('Confirm')
  await said('Schedule canceled.')
  // The entry had the focus and is gone, but the focus isn't.
  await p.waitForFunction(() => document.activeElement !== document.body)
  assert.deepEqual(
    (await jobs()).map((j) => j.provider + ' ' + j.status).sort(),
    ['instagram scheduled', 'youtube canceled'],
  )

  // Planning a post that is scheduled already leads to its Change time.
  await visit('Drafts')
  await p.locator('.row').first().click()
  await p.getByRole('textbox', { name: 'Caption' }).fill('Up earliest #hike')
  await visit('Calendar')
  await click('Week')
  await reveal(add, 'Next week')
  await add.click()
  await dialog.locator('input').fill(field(11))
  await click('Continue My trail')
  await p.getByText(/Choose Change time below/).waitFor()
  await click('Change time for @sample.creator')
  assert.equal(await start.inputValue(), field(11))
  await click('Go back')
  await click('Save draft')
  await said('Draft saved.')
  // Giving up the old time isn't giving up the new one.
  await click('Cancel schedule for @sample.creator')
  await click('Confirm')
  await said('Schedule canceled for 1 account.')
  await p.getByText(/Choose Schedule below/).waitFor()
  const include = async (account) => {
    await p.getByLabel('Include ' + account).check()
    await click('Schedule')
    assert.equal(await start.inputValue(), field(11))
  }
  await include('@sample.creator')
  await start.fill(field(12))
  await click('Confirm')
  await said('Scheduled for 1 account.')
  await p.locator('.planned').waitFor({ state: 'detached' })
  // Scheduling one account at the new time leaves it for the other one.
  await p.getByRole('textbox', { name: 'Caption' }).fill('Up first #hike')
  await plan('Continue My trail', 11)
  await include('Sample channel')
  await click('Confirm')
  await button('Change time for Sample channel').waitFor()
  await p.getByText(/Choose Change time below/).waitFor()
  await click('Change time for @sample.creator')
  assert.equal(await start.inputValue(), field(11))
  await click('Confirm')
  await p.locator('.planned').waitFor({ state: 'detached' })
  // Another time than the planned one means it isn't wanted any more.
  await p.getByRole('textbox', { name: 'Caption' }).fill('Up last #hike')
  await plan('Continue My trail', 12)
  await click('Change time for @sample.creator')
  await start.fill(field(13))
  await click('Confirm')
  await said('Scheduled for 1 account.')
  await p.locator('.planned').waitFor({ state: 'detached' })
  // An account that can't move doesn't hold it back.
  await p.getByRole('checkbox', { name: 'YouTube Short' }).uncheck()
  await plan('Continue My trail', 12)
  await click('Change time for @sample.creator')
  assert.equal(await start.inputValue(), field(12))
  await click('Confirm')
  await p.locator('.planned').waitFor({ state: 'detached' })
  await p.getByText(/Not selected above, but still scheduled/).waitFor()
  // Sending one account's post right away leaves the time for the other one.
  await p.getByRole('checkbox', { name: 'YouTube Short' }).check()
  await plan('Continue My trail', 14)
  await click('Simulate now to Sample channel')
  await click('Confirm')
  await click('Continue in background')
  await said('Published to 1 account.')
  await planned.waitFor()
  await click('Change time for @sample.creator')
  assert.equal(await start.inputValue(), field(14))
  await click('Confirm')
  await p.locator('.planned').waitFor({ state: 'detached' })

  // Statistics, side by side and then one account at a time.
  await visit('Analytics')
  await p.locator('.channel-row dl').nth(1).waitFor()
  const row = p.getByRole('button', { name: /^@sample.creator/ })
  await row.click()
  await p.getByText('These numbers are made up.').waitFor()
  assert.equal(await focused(), 'Back to accounts')
  await click('Back to accounts')
  await row.waitFor()
  // Only Instagram has the last 24 hours, and YouTube says why it doesn't.
  await click('24 hours')
  await p.getByText(/^YouTube takes up to three days/).waitFor()
  assert.equal(await p.locator('.channel-row').count(), 1)
  await row.click()
  await p.getByText('Last 24 hours, still updating').waitFor()
  assert.equal(await p.locator('.chart').count(), 0)
  await fits('The last 24 hours')
  await dropdown(p, 'Account').click()
  await p.getByRole('group', { name: 'YouTube' }).getByRole('option').first().click()
  await p.locator('.chart').waitFor()
  assert.equal(await button('24 hours').count(), 0)
  assert.equal(await button('7 days').getAttribute('aria-pressed'), 'true')
  await click('Back to accounts')
  await click('30 days')
  // Forgets the 7 days it just read, which have to fail to load later on.
  await p.reload()
  await row.click()
  await click('Back to accounts')
  await row.waitFor()
  // After the letter that stands in for its picture.
  assert.match(await focused(), /^S@sample.creator/)
  await row.press('Enter')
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
  await pick(dropdown(p, 'Account'), 'Sample channel')
  await p.getByText(/Numbers from YouTube Analytics/).waitFor()
  await p.locator('.tile').getByText(/^Before: /).first().waitFor()
  await click('Back to accounts')
  assert.match(await focused(), /^SSample channel/)
  await pick(dropdown(p, 'Account'), 'Sample channel')
  await p.locator('.tile').getByText(/^Before: /).first().waitFor()
  assert.equal(await p.locator('.change:is(.up, .down), .hit, .times').count(), 0)
  // One video: what people do with it, and what its creator can change.
  await p.getByText('What people searched for').waitFor()
  const details = p.getByRole('button', { name: /^Details of / }).first()
  const which = await details.getAttribute('aria-label')
  await details.click()
  await p.getByText(/made up, and nothing you change here is kept/).waitFor()
  assert.equal(await focused(), 'Back to the channel')
  await p.locator('.chart').first().press('End')
  await p.locator('.tip').getByText(/of views$/).waitFor()
  await button('Reply').first().click()
  await p.getByLabel(/^Your reply to /).fill('The north ridge')
  await click('Post reply')
  await said('Your reply is on YouTube.')
  await p.locator('.comments').getByText('The north ridge', { exact: true }).waitFor()
  await click('Held for review')
  await click('Approve')
  await p.getByText('Nothing is waiting for you.').waitFor()
  assert.equal(await button('Save on YouTube').isDisabled(), true)
  await p.locator('.video').getByLabel('Title', { exact: true }).fill('a < b')
  await p.getByText('Remove < and > from the title and description.').waitFor()
  assert.equal(await button('Save on YouTube').isDisabled(), true)
  await p.locator('.video').getByLabel('Title', { exact: true }).fill('A better title')
  await click('Save on YouTube')
  await said('Saved on YouTube.')
  await pick(dropdown(p, 'Playlist'), 'Mountain mornings')
  await click('Add video')
  await said('Added to the playlist.')
  await pick(dropdown(p, 'Language'), 'Hindi')
  const captions = (text) =>
    p.getByLabel('Caption file').setInputFiles({
      name: 'trail.srt',
      mimeType: 'text/plain',
      buffer: Buffer.from(text),
    })
  await captions('no times in here')
  await click('Add captions')
  await p.getByRole('status').getByText(/SRT/).waitFor()
  await captions('1\n00:00:00,000 --> 00:00:01,000\nनमस्ते\n')
  await click('Add captions')
  await said(/^Sent to YouTube/)
  await fits('One video')
  await click('Back to the channel')
  await details.waitFor()
  assert.equal(await focused(), which)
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
  await dialog.getByText(/already connected/).waitFor()
  await click('Renew access')
  await dialog.waitFor({ state: 'detached' })

  // On a phone the lists move under Calendar, and the week is a list of days.
  await p.setViewportSize({ width: 375, height: 800 })
  await p.waitForFunction(
    () => document.querySelectorAll('.sidebar nav a').length === 5,
  )
  await visit('Calendar')
  await click('Week')
  await reveal(chip, 'Next week')
  // The one that was sent is there too when today is in the same week.
  await chip.last().click()
  await click('Close')
  await fits('Agenda')
  await click('Month')
  const cell = p.getByRole('button', { name: new RegExp('^' + day + ', 1 post') })
  const openDay = async () => {
    await p.locator('.month').waitFor()
    if (!(await cell.count())) await click('Next month')
    await cell.click()
  }
  await openDay()
  // Nothing in it is highlighted until someone uses the keyboard.
  assert.equal(await focused(), 'Posts on this day')
  assert.equal(await dialog.locator(':focus-visible').count(), 0)
  assert.equal(await dialog.evaluate((el) => getComputedStyle(el).outlineStyle), 'none')
  // From the day to one of its posts, and back to the day.
  await dialog.getByRole('button', { name: /^My trail/ }).click()
  await dialog.getByText('@sample.creator').waitFor()
  await click('Close')
  const listed = dialog.getByRole('button', { name: /^My trail/ })
  await listed.waitFor()
  // Editing it asks about other unsaved work, in front of everything else.
  const edit = async (answer) => {
    await listed.click()
    await click('Edit post')
    await click(answer)
    assert.equal(await dialog.count(), 0)
  }
  await click('Close')
  await visit('Create')
  await click('New post')
  await p.locator('.prompt input[type=file]').setInputFiles({
    name: 'other.mp4',
    mimeType: 'video/mp4',
    buffer: video,
  })
  await p.getByRole('textbox', { name: 'Caption' }).fill('Not saved yet')
  await visit('Calendar')
  await openDay()
  await edit('Keep editing')
  // A day that's over can't have a new post, so its list offers today.
  await click('Previous month')
  await p.locator('.month button').nth(10).click()
  await dialog.getByText('This day is over, so a new post goes on today.').waitFor()
  await click('Post today')
  await dialog.getByRole('heading', { name: 'Plan a post' }).waitFor()
  const offered = new Date(await dialog.locator('input').inputValue())
  // Close to midnight, today can end while this runs.
  assert.ok(Math.abs(offered - Date.now()) < 24 * 3600000)
  assert.ok(offered.getTime() > Date.now() - 60000)
  await click('Go back')
  await gone()
  await click('Today')
  await openDay()
  await edit('Discard changes')
  await p.getByRole('heading', { name: 'Edit draft' }).waitFor()
  await visit('Calendar')
  await p
    .getByRole('navigation', { name: 'Calendar and lists' })
    .getByRole('link', { name: /^Scheduled/ })
    .click()
  // Instagram has no titles, so its record is named after the file.
  await p.locator('.record').getByText('trail.mp4').waitFor()

  // The studio follows 500 posts. The calendar asks for the others, and says
  // that a week is empty only once it knows.
  await p.setViewportSize({ width: 1300, height: 900 })
  await visit('Calendar')
  await click('Week')
  const [one] = await jobs()
  const sent = { ...one, status: 'published', post: 'sent', title: 'Elsewhere' }
  let answer
  const asked = new Promise((resolve) => (answer = resolve))
  await p.route(/\/api\/jobs$/, (route) =>
    route.fulfill({
      json: Array.from({ length: 500 }, (_, i) => ({ ...sent, id: 'j' + i, due: i })),
    }),
  )
  await p.route(/\/api\/jobs\?/, async (route) => {
    const from = Number(new URL(route.request().url()).searchParams.get('from'))
    await asked
    await route.fulfill({ json: [{ ...sent, id: 'x', due: from + 12 * 3600000 }] })
  })
  await p.reload()
  await click('Next week')
  await p.waitForTimeout(300)
  assert.equal(await p.locator('.nothing').count(), 0)
  answer()
  const other = p.getByRole('button', { name: /^Elsewhere, / })
  await other.waitFor()
  // It can't be moved, and trying to isn't a click on the time below it.
  await other.hover()
  await p.mouse.down()
  const box = await other.boundingBox()
  await p.mouse.move(box.x + 20, box.y + 120, { steps: 4 })
  await p.mouse.up()
  assert.equal(await dialog.count(), 0)
  await p.unroute(/\/api\/jobs\?/)
  await p.route(/\/api\/jobs\?/, (route) => route.abort())
  await click('Next week')
  await p.getByText(/^Some older posts are missing/).waitFor()
  assert.equal(await p.locator('.nothing').count(), 0)
  await p.unrouteAll()

  // A small phone, by touch, in a language with digits of its own.
  const phone = await b.newContext({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
    isMobile: true,
    locale: 'fa-IR',
    storageState: await context.storageState(),
  })
  const q = await phone.newPage()
  q.setDefaultTimeout(6000)
  await q.route(/\/api\/analytics\/[^/]+$|\/api\/analytics\/[^/]+\?/, async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.totals.views = { now: 150, before: 100 }
    json.totals.interactions = { now: 10001, before: 10000 }
    await route.fulfill({ response, json })
  })
  await q.route('**/posts?days=*', (route) => route.abort())
  await q.goto(url + '#analytics')
  await q.getByRole('button', { name: /^@sample.creator/ }).tap()
  await q.locator('.tile .change.up').first().waitFor()
  assert.equal(await q.getByText('Same as before').count(), 1)
  await q.getByText('These come from your posts, which couldn’t be loaded.').waitFor()
  const plot = q.locator('.chart')
  await plot.scrollIntoViewIfNeeded()
  const { width } = await plot.boundingBox()
  for (const x of [0.3, 0.55, 0.95]) {
    await plot.tap({ position: { x: width * x, y: 100 } })
    // It has to stay once the finger is gone.
    await q.waitForTimeout(150)
    const tip = await q.locator('.tip').boundingBox()
    assert.ok(tip && tip.x >= 0 && tip.x + tip.width <= 320, 'The value is cut off')
  }
  // The grid shows days of the Gregorian calendar, so its title does too.
  await q.goto(url + '#calendar')
  const year = new Date().toLocaleDateString('fa-IR', { calendar: 'gregory', year: 'numeric' })
  for (const view of ['Week', 'Month']) {
    await q.getByRole('button', { name: view, exact: true }).tap()
    await q.locator('.calendar h2').getByText(year).waitFor()
  }
  // A request can still be waiting for its answer.
  await q.unrouteAll({ behavior: 'ignoreErrors' })
  await phone.close()
  assert.deepEqual(errors, [])
  console.log('Calendar, statistics and post options passed in Chrome')
} catch (e) {
  // The page can be gone too, which mustn't hide what went wrong first.
  console.error(e)
  console.log(await p.locator('body').innerText().catch(String))
  throw e
} finally {
  await b.close()
}
