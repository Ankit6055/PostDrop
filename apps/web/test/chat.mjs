// Plans posts by chatting, in Chrome against the running server. Only what
// OpenAI would answer is made up, since tests have no key.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { createUser, signIn } from '../../api/test/identity.mjs'
import { barriers } from './axe.mjs'
import { dropdown, pick } from './pick.mjs'

const video = execFileSync(
  'ffmpeg',
  '-loglevel error -f lavfi -i color=c=blue:s=180x320:r=30 -t 4 -c:v libx264 -movflags frag_keyframe+empty_moov -f mp4 pipe:1'.split(
    ' ',
  ),
)
// The same video as another file.
const another = Buffer.concat([video, Buffer.from([0, 0, 0, 8, ...Buffer.from('free')])])
const url = 'http://localhost:5173/'
const b = await chromium.launch({ channel: 'chrome' })
const context = await b.newContext({
  // High enough for all of a plan, so that the message field covers none of it.
  viewport: { width: 1300, height: 1400 },
  locale: 'en-GB',
})
const p = await context.newPage()
p.setDefaultTimeout(8000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (/Content Security Policy/.test(m.text())) errors.push(m.text())
})
const button = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const card = p.locator('.plan')
const message = p.getByRole('textbox', { name: 'Message' })
const attach = (name, buffer) =>
  p.locator('input[type=file][aria-label$="video"]').setInputFiles({ name, mimeType: 'video/mp4', buffer })
const get = (path) => p.evaluate((path) => fetch('/api' + path).then((r) => r.json()), path)
const day = new Date(Date.now() + 3 * 86400000).toLocaleDateString('sv')
const shown = (due) => new Date(due).toLocaleString('sv').slice(0, 16).replace(' ', 'T')

const asked = []
let next
let made = 0
await p.route('**/api/memories', async (route) => {
  // The server of the tests has no key, which the page would say.
  if (route.request().method() !== 'GET') return route.continue()
  const r = await route.fetch()
  await route.fulfill({ response: r, json: { ...(await r.json()), ready: true } })
})
await p.route('**/api/chat', async (route) => {
  asked.push(route.request().postDataJSON())
  const parts = next(asked.at(-1))
  if (parts.error) return route.fulfill({ status: 429, json: parts })
  const events = [
    { type: 'start' },
    ...parts.flatMap((x) => {
      const id = 'c' + made++
      return typeof x === 'string'
        ? [{ type: 'text-start', id }, { type: 'text-delta', id, delta: x }, { type: 'text-end', id }]
        : [
            { type: 'tool-input-available', toolCallId: id, toolName: x[0], input: x[2] ?? {} },
            x[1] instanceof Error
              ? { type: 'tool-output-error', toolCallId: id, errorText: x[1].message }
              : { type: 'tool-output-available', toolCallId: id, output: x[1] },
          ]
    }),
    { type: 'finish' },
  ]
  await route.fulfill({
    contentType: 'text/event-stream',
    body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n',
  })
})
const say = async (text, answer) => {
  next = answer
  await message.fill(text)
  await message.press('Enter')
  await p.getByText('Thinking…').waitFor({ state: 'detached' })
}
const proposal = (destinations, rest) => [
  'plan_post',
  {
    note: '',
    plan: {
      destinations,
      caption: 'Chai in the hills',
      title: 'Chai in the hills',
      description: '',
      tags: [],
      visibility: null,
      kids: null,
      ai: false,
      paid: false,
      collaborators: [],
      ...rest,
    },
  },
]

try {
  await context.addCookies([{ ...signIn(createUser()), url }])
  await p.goto(url + '#connections')
  for (const name of ['instagram', 'youtube']) {
    await click('Connect ' + name)
    await click('Connect account')
    await button('Connect ' + name).waitFor({ state: 'detached' })
  }
  const { accounts } = await get('/accounts')
  const [ig, yt] = ['instagram', 'youtube'].map((x) => accounts.find((a) => a.provider === x).id)

  // It comes before Create.
  const links = p.getByRole('navigation', { name: 'Studio' }).getByRole('link')
  assert.deepEqual((await links.allInnerTexts()).slice(0, 2), ['Chat', 'Create'])
  await links.first().click()
  await p.getByRole('heading', { name: 'What do you want to post?' }).waitFor()
  assert.deepEqual(await barriers(p), [])
  assert.ok(await button('Send').isDisabled())
  await p.getByRole('button', { name: /^Post this on Instagram/ }).click()
  assert.match(await message.inputValue(), /10 PM/)

  // An upload and its instructions go together.
  await attach('chai.mp4', video)
  await say('Instagram at 10 pm, YouTube at 11 pm', () => [
    proposal([{ account: ig, at: day + 'T22:00' }, { account: yt, at: day + 'T23:00' }]),
  ])
  assert.deepEqual(asked[0].usual.toSorted(), [ig, yt].toSorted())
  assert.equal(asked[0].video.name, 'chai.mp4')
  await button('Remove video').waitFor()
  await card.getByText('Add the visibility and the audience first.').waitFor()
  assert.ok(await card.getByRole('button', { name: 'Schedule' }).isDisabled())
  assert.equal((await get('/jobs')).length, 0)
  await pick(dropdown(card, 'Visibility'), 'Public')
  await pick(dropdown(card, 'Made for kids?'), 'No')
  await card.getByLabel('Label it as made with AI').check()
  assert.deepEqual(await barriers(p), [])

  // Leaving would lose it, so the browser asks.
  const leaving = () => p.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })))
  assert.ok(await leaving())

  // A session that ends takes nothing along. The plan is back after signing in.
  await p.route('**/api/memories', (route) => route.fulfill({ status: 401, json: {} }), { times: 1 })
  await card.getByRole('button', { name: 'Remember' }).click()
  await p.locator('.composer').waitFor()
  await links.first().click()
  await card.getByLabel('Instagram caption').waitFor()
  assert.equal(await dropdown(card, 'Visibility').innerText(), 'Public')
  await p.getByText('Instagram at 10 pm, YouTube at 11 pm').waitFor()
  await pick(dropdown(card, 'Visibility'), 'Unlisted')
  await pick(dropdown(card, 'Visibility'), 'Public')
  await pick(dropdown(card, 'Made for kids?'), 'Yes')
  await pick(dropdown(card, 'Made for kids?'), 'No')
  await card.getByLabel('Label it as made with AI').setChecked(false)
  await card.getByLabel('Label it as made with AI').check()

  // What was chosen by hand can be kept for next time.
  await card.getByRole('button', { name: 'Remember' }).click()
  await card.getByText(/^Saved to memory/).waitFor()
  assert.deepEqual((await get('/memories')).memories.map((m) => m.text).toSorted(), [
    'Always label videos as made with AI.',
    'YouTube videos are not made for kids.',
    'YouTube videos are public.',
  ])
  // Choosing something else asks again, and what was saved isn't saved twice.
  await card.getByLabel('Label it as made with AI').uncheck()
  await card.getByRole('button', { name: 'Remember' }).click()
  await card.getByText(/^Saved to memory.*Don’t label/).waitFor()
  assert.equal((await get('/memories')).memories.length, 4)
  // Going back makes the first one the newest, so it wins again.
  await card.getByLabel('Label it as made with AI').check()
  await card.getByRole('button', { name: 'Remember' }).click()
  await card.getByText(/^Saved to memory.*Always label/).waitFor()
  const again = (await get('/memories')).memories.map((m) => m.text)
  const place = (words) => again.findIndex((x) => x.startsWith(words))
  assert.equal(again.length, 4)
  assert.ok(place('Always label') < place('Don’t label'))
  await card.getByRole('button', { name: 'Schedule' }).click()
  await card.locator('.strip').getByText('Scheduled', { exact: true }).waitFor()
  assert.ok(!(await leaving()))
  // The button is gone, so the focus is on what became of it.
  await p.waitForFunction(() => document.activeElement.textContent === 'Scheduled')
  const times = async () =>
    Object.fromEntries((await get('/jobs')).filter((j) => j.status === 'scheduled').map((j) => [j.provider, shown(j.due)]))
  assert.deepEqual(await times(), { instagram: day + 'T22:00', youtube: day + 'T23:00' })
  const [draft] = await get('/posts')
  assert.deepEqual(
    [draft.draft.reel.ai, draft.draft.short.ai, draft.draft.privacy, draft.draft.audience],
    [true, true, 'public', 'general'],
  )
  // The video is with the post now, so the next one can be added.
  await p.getByLabel('Add video').waitFor({ state: 'attached' })

  // A change waits for its own confirmation, and changes only what it's about.
  await say('YouTube at 11:30, and not on Instagram', ({ plan }) => [
    ['plan_post', { note: 'Only YouTube now.', plan: { ...plan, destinations: [{ account: yt, at: day + 'T23:30' }] } }],
  ])
  assert.equal(asked[1].scheduled, true)
  assert.equal(asked[1].plan.visibility, 'public')
  assert.equal((await times()).youtube, day + 'T23:00')
  await p.getByText('Only YouTube now.').waitFor()
  await card.getByRole('button', { name: 'Update schedule' }).click()
  await card.locator('.strip').getByText('Scheduled', { exact: true }).waitFor()
  assert.deepEqual(await times(), { youtube: day + 'T23:30' })
  assert.equal((await get('/posts')).length, 1)
  // What is canceled elsewhere stays canceled, also when the rest changes.
  const cancel = async (provider) => {
    const job = (await get('/jobs')).find((j) => j.provider === provider && j.status === 'scheduled')
    await p.evaluate(
      ({ id, version }) =>
        fetch('/api/jobs/' + id, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'cancel', version }),
        }),
      job,
    )
  }
  const both = ({ plan }) => [
    ['plan_post', { note: '', plan: { ...plan, destinations: [{ account: ig, at: day + 'T22:00' }, { account: yt, at: day + 'T23:30' }] } }],
  ]
  await say('And Instagram at 10 after all', both)
  await card.getByRole('button', { name: 'Update schedule' }).click()
  await card.locator('.strip').getByText('Scheduled', { exact: true }).waitFor()
  assert.deepEqual(await times(), { instagram: day + 'T22:00', youtube: day + 'T23:30' })
  await cancel('instagram')
  await p.getByText('What you canceled outside this chat was taken out of the plan.').waitFor({ timeout: 40000 })
  assert.equal(await card.getByText('@sample.creator').count(), 0)
  await card.locator('.strip').getByText('Scheduled', { exact: true }).waitFor()

  // Also when that is noticed while an answer is being made from the older plan.
  await say('And Instagram at 10 after all', both)
  await card.getByRole('button', { name: 'Update schedule' }).click()
  await card.locator('.strip').getByText('Scheduled', { exact: true }).waitFor()
  let answer
  await p.route('**/api/chat', async (route) => {
    await new Promise((resolve) => (answer = resolve))
    await route.fallback()
  }, { times: 1 })
  next = both
  await message.fill('YouTube at 11:30')
  await message.press('Enter')
  await p.getByText('Thinking…').waitFor()
  await cancel('instagram')
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await p.waitForResponse((r) => r.url().endsWith('/api/jobs')).catch(() => {})
  answer()
  await p.getByText('What you canceled outside this chat was taken out of the plan.').waitFor({ timeout: 40000 })
  assert.equal(await card.getByText('@sample.creator').count(), 0)
  assert.deepEqual(await times(), { youtube: day + 'T23:30' })

  // So does one made by hand.
  await card.getByLabel('YouTube title').fill('Better')
  await card.getByRole('button', { name: 'Update schedule' }).click()
  await card.locator('.strip').getByText('Scheduled', { exact: true }).waitFor()
  assert.equal((await get('/jobs')).find((j) => j.status === 'scheduled').title, 'Better')

  // An account that is refused doesn't cost the post its old place.
  const refuse = (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { error: 'Choose another day.' } })
      : route.continue()
  await p.route('**/api/jobs', refuse)
  await say('On Instagram instead', ({ plan }) => [
    ['plan_post', { note: '', plan: { ...plan, destinations: [{ account: ig, at: day + 'T22:00' }] } }],
  ])
  // It was there before, and canceled, so this is a retry.
  await p.route('**/api/jobs/*', (route) =>
    route.request().postDataJSON().action === 'retry'
      ? route.fulfill({ status: 409, json: { error: 'Choose another day.' } })
      : route.continue(),
  )
  await card.getByRole('button', { name: 'Update schedule' }).click()
  await card.getByText('Choose another day.').waitFor()
  await p.getByText('Sample channel stays scheduled until the rest goes through.').waitFor()
  assert.deepEqual(await times(), { youtube: day + 'T23:30' })
  await p.unroute('**/api/jobs', refuse)
  await p.unroute('**/api/jobs/*')
  await card.getByRole('button', { name: 'Update schedule' }).click()
  await card.locator('.strip').getByText('Scheduled', { exact: true }).waitFor()
  assert.deepEqual(await times(), { instagram: day + 'T22:00' })

  // Stop doesn't send what was being written.
  let release
  await p.route('**/api/chat', async (route) => {
    const held = new Promise((resolve) => (release = resolve))
    await held
    await route.fallback()
  }, { times: 1 })
  next = ({ plan }) => [['plan_post', { note: 'Too late.', plan: { ...plan, title: 'Wrong video' } }]]
  const before = asked.length
  await message.fill('Instagram at 9')
  await message.press('Enter')
  await message.fill('half written')
  await click('Stop')
  await button('Send').waitFor()
  assert.equal(await message.inputValue(), 'half written')
  release()
  assert.ok(asked.length <= before + 1)

  // Another video is another post. This one goes out at once.
  await p.getByRole('button', { name: '@sample.creator' }).click()
  await p.route('**/api/chat', async (route) => {
    await new Promise((resolve) => (release = resolve))
    await route.fallback().catch(() => {})
  }, { times: 1 })
  // An answer about the last post isn't for this one.
  await message.fill('Call it something else')
  await message.press('Enter')
  await p.getByText('Thinking…').waitFor()
  await attach('second.mp4', another)
  release()
  await p.getByText('Thinking…').waitFor({ state: 'detached' })
  await card.waitFor({ state: 'detached' })
  await button('Remove video').waitFor()
  await say('Post it now', () => [
    ['save_memory', { id: 'm', text: 'Posts go to YouTube.' }],
    proposal([{ account: yt, at: null }], { visibility: 'public', kids: false, title: 'Second' }),
  ])
  assert.deepEqual(asked.at(-1).usual, [yt])
  assert.equal(asked.at(-1).plan, null)
  await p.getByText('Saved to memory: Posts go to YouTube.').waitFor()
  await p.getByText('Another plan came after this one.').first().waitFor()
  await card.getByText('goes out as soon as you confirm').waitFor()
  await card.getByRole('button', { name: 'Simulate now' }).click()
  await p.getByRole('dialog').getByText('Your post is published').waitFor({ timeout: 20000 })
  await click('Done')
  await card.locator('.strip').getByText('Sent').waitFor()
  assert.equal((await get('/posts')).length, 2)

  // Create has the same post, with everything else it can have.
  await card.getByRole('button', { name: 'Open in Create' }).click()
  await p.getByRole('heading', { name: 'Edit post' }).waitFor()
  assert.equal(await p.locator('.composer').getByLabel('Title').inputValue(), 'Second')
  await links.first().click()
  await card.waitFor()

  // A failure keeps the message, and can be tried again.
  await say('And?', () => ({ error: 'You’ve sent 100 messages today.' }))
  await p.getByText('You’ve sent 100 messages today.').waitFor()
  next = () => ['All done.']
  await click('Try again')
  await p.getByText('All done.').waitFor()
  const full = ['save_memory', new Error('Delete one first.')]
  await say('Remember this', () => [full, ['save_memory', { id: 'm', text: 'Saved after all.' }]])
  await p.getByText('Saved to memory: Saved after all.').waitFor()
  assert.equal(await p.getByText('Not saved to memory.').count(), 0)
  await say('Remember that', () => [full, ['save_memory', { id: 'm', text: 'Another' }, { text: 'Another' }]])
  await p.getByText('Not saved to memory. Delete one first.').waitFor()
  await say('Nonsense', () => [])
  await p.getByText('No plan came out of that.', { exact: false }).waitFor()

  // Memory can be read, corrected and cleared.
  await p.getByRole('button', { name: /^Memory/ }).click()
  const dialog = p.getByRole('dialog', { name: 'Memory' })
  await dialog.getByLabel('Add a preference').fill('Instagram at 19:00')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await dialog.getByRole('button', { name: 'Edit “Instagram at 19:00”' }).click()
  await dialog.getByRole('textbox', { name: 'Memory', exact: true }).fill('Instagram at 20:00')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.getByText('Instagram at 20:00').waitFor()
  assert.deepEqual(await barriers(p), [])
  for (let left = 5; left; left--) {
    await dialog.getByRole('button', { name: /^Delete/ }).first().click()
    await p.waitForFunction((n) => document.querySelectorAll('dialog[open] li').length === n, left - 1)
  }
  await dialog.getByText('Nothing yet.', { exact: false }).waitFor()
  await dialog.getByRole('button', { name: 'Done' }).click()
  assert.deepEqual((await get('/memories')).memories, [])

  // A phone has it beside Create.
  await p.setViewportSize({ width: 375, height: 750 })
  const tabs = p.getByRole('navigation', { name: 'Chat and Create' })
  await tabs.getByRole('link', { name: 'Create' }).click()
  await p.locator('.composer').waitFor()
  await tabs.getByRole('link', { name: 'Chat' }).click()
  await card.waitFor()
  assert.equal(await p.evaluate(() => document.body.scrollWidth - innerWidth), 0)
  // At the end of the page, the message field covers none of the card.
  const [end, form] = await p.evaluate(() => {
    scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
    return ['.plan', '.prompt'].map((x) => document.querySelector(x).getBoundingClientRect())
  })
  assert.ok(end.bottom <= form.top, `The message field covers ${end.bottom - form.top}px of the card`)
  await click('New chat')
  await p.getByRole('heading', { name: 'What do you want to post?' }).waitFor()

  // What is dropped and isn't a video is refused.
  await p.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'notes.txt', { type: 'text/plain' }))
    document.querySelector('.thread').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  await p.getByText('Choose an MP4 or MOV video.').waitFor()
  assert.deepEqual(errors, [])
  console.log('Chat plans, schedules, changes and remembers')
} finally {
  await b.close()
}
