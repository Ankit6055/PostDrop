// How the highlight of the current tab moves, in the sidebar, in the tab bar of
// phones, in the switcher they have under Calendar and in a row of choices. Every animation is held the moment
// it starts, so what's measured doesn't depend on how fast this computer is.
import assert from 'node:assert/strict'

const side = '.sidebar nav'
const lists = '.planning'
const desktop = { width: 1200, height: 930 }
const phone = { width: 390, height: 844 }
const short = { duration: 200, easing: 'ease' }
// The tab bar is as wide as the phone, so there it takes longer.
const long = { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }

// Needs a page of a context that is signed in. It's left collapsed.
export async function checkHighlight(p, url) {
  p.setDefaultTimeout(6000)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.setViewportSize(desktop)
  await p.addInitScript(() => {
    window.runs = []
    const { animate } = Element.prototype
    Element.prototype.animate = function (...args) {
      const run = animate.apply(this, args)
      if (this.matches('.pill')) {
        run.pause()
        window.runs.push(run)
      }
      return run
    }
  })
  const until = async (what, check, arg) => {
    try {
      await p.waitForFunction(check, arg)
    } catch (cause) {
      throw new Error('Waited too long for ' + what, { cause })
    }
  }
  const count = () => p.evaluate(() => window.runs.length)
  const visit = async (tab, nav = side) => {
    await p.locator(`${nav} a[href="#${tab}"]`).click()
    await until(
      `${tab} to be current in ${nav}`,
      ([nav, tab]) =>
        document.querySelector(`${nav} [aria-current]`)?.hash === '#' + tab,
      [nav, tab],
    )
  }
  const resize = async (size, shown) => {
    await p.setViewportSize(size)
    await p.locator(shown).waitFor()
  }
  // Where the highlight and its tab are, at a time in its last animation.
  const at = (nav, time) =>
    p.evaluate(
      ([nav, time]) => {
        const run = window.runs.at(-1)
        if (time !== undefined) run.currentTime = time
        const pill = document.querySelector(`${nav} [aria-current] .pill`)
        const box = (el) => {
          const { x, y } = el.getBoundingClientRect()
          const from = document.querySelector(nav).getBoundingClientRect()
          return [x - from.x, y - from.y]
        }
        return {
          pill: box(pill),
          tab: box(pill.parentElement),
          opacity: Number(getComputedStyle(pill).opacity),
          moving: pill.getAnimations().length,
          own: run?.effect.target === pill,
          timing: run?.effect.getTiming(),
        }
      },
      [nav, time],
    )
  const same = (a, b, what) =>
    assert.ok(
      a.every((n, i) => Math.abs(n - b[i]) < 1),
      `${what}: ${a} is not ${b}`,
    )
  const settled = async (nav, what) => {
    const now = await at(nav)
    assert.equal(now.moving, 0, what + ' still moves')
    same(now.pill, now.tab, what)
    assert.equal(now.opacity, 1)
  }
  // Goes to a tab without anything moving.
  const jumps = async (tab, nav, what) => {
    const before = await count()
    await visit(tab, nav)
    assert.equal(await count(), before, what + ' started an animation')
  }
  // Goes to a tab, and leaves the highlight on its way there.
  const slides = async (tab, nav, axis, timing = short) => {
    const what = `${nav} to ${tab}`
    const before = await count()
    const { pill: start } = await at(nav)
    await visit(tab, nav)
    assert.equal(await count(), before + 1, what + ' did not slide once')
    const first = await at(nav, 0)
    assert.ok(first.own && first.moving === 1, what)
    assert.equal(first.timing.duration, timing.duration)
    assert.equal(first.timing.easing, timing.easing)
    same(first.pill, start, what + ' jumped')
    const last = await at(nav, timing.duration)
    same(last.pill, last.tab, what + ' ended elsewhere')
    const { pill, tab: end } = await at(nav, 60)
    const done = (pill[axis] - start[axis]) / (end[axis] - start[axis])
    assert.ok(done > 0.3 && done < 0.8, `${what} was at ${done} after 60ms`)
    assert.ok(Math.abs(pill[1 - axis] - end[1 - axis]) < 1, what + ' strayed')
  }
  const down = 1
  const across = 0

  // The page opens with the highlight in place.
  await p.goto(url + '#create')
  await p.locator(side).waitFor()
  await p.evaluate(() => document.fonts.ready)
  await settled(side, 'The first highlight')
  assert.equal(await count(), 0)
  assert.deepEqual(
    await p.locator(side + ' a').evaluateAll((links) => links.map((a) => a.hash)),
    ['#chat', '#create', '#calendar', '#scheduled', '#drafts', '#analytics', '#history', '#connections'],
  )
  // Each click but the first comes while the highlight is on its way.
  for (const name of ['Expand sidebar', 'Collapse sidebar']) {
    const toggle = p.getByRole('button', { name, exact: true })
    if (await toggle.count()) {
      const [start, middle, end] = await toggle.evaluate(async (button) => {
        const sidebar = button.closest('.sidebar')
        const measure = () => [
          sidebar.offsetWidth,
          document.querySelector('.view').offsetLeft,
          sidebar.querySelector('nav a svg').getBoundingClientRect().x,
          sidebar.querySelector('nav a').getBoundingClientRect().y,
        ]
        const start = measure()
        button.click()
        await Promise.resolve()
        const transitions = sidebar.getAnimations({ subtree: true })
          .filter((run) => run instanceof CSSTransition)
        for (const run of transitions) {
          run.pause()
          run.currentTime = 80
        }
        const middle = measure()
        for (const run of transitions) run.finish()
        return [start, middle, measure()]
      })
      for (const i of [0, 3])
        assert.ok((middle[i] - start[i]) * (end[i] - middle[i]) > 0, name)
      assert.equal(middle[0], middle[1], 'Workspace follows the sidebar')
      assert.equal(start[2], middle[2], 'Icon stays in its column')
      assert.equal(middle[2], end[2])
    }
    for (const tab of ['history', 'calendar', 'create'])
      await slides(tab, side, down)
  }

  // A slide that is cut short by a phone's width is over, and the resize itself
  // moves nothing, there or back.
  await slides('calendar', side, down)
  let before = await count()
  await resize(phone, lists)
  await settled(lists, 'The highlight on a phone')
  await settled(side, 'The highlight of the tab bar')
  assert.equal(await count(), before)
  await slides('scheduled', lists, across)
  await slides('history', lists, across)
  await slides('calendar', lists, across)
  // The switcher opens with its own highlight in place.
  await slides('drafts', side, across, long)
  await slides('calendar', side, across, long)
  await settled(lists, 'The switcher')
  // Further down a page the bar is drawn smaller, and grows with the next tap.
  // The highlight still starts from the tab it was on.
  await visit('create')
  for (const top of [100, 300]) {
    await p.evaluate((top) => scrollTo({ top, behavior: 'instant' }), top)
    await until('the page to move', (top) => scrollY === top, top)
    await p.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
  }
  await until('the bar to shrink', (nav) =>
    document.querySelector(nav).getBoundingClientRect().height < 52, side)
  const along = () =>
    p.evaluate((nav) => {
      const bar = document.querySelector(nav)
      const pill = bar.querySelector('[aria-current] .pill')
      const { x, width } = bar.getBoundingClientRect()
      return (pill.getBoundingClientRect().x - x) / width
    }, side)
  await p.evaluate(() => window.runs.forEach((run) => run.finish()))
  const was = await along()
  await visit('drafts')
  await at(side, 0)
  const starts = await along()
  assert.ok(Math.abs(starts - was) < 0.005, `Started at ${starts}, not ${was}`)
  // It's still growing, and would take that along to a wide screen.
  await until('the bar to grow', (nav) =>
    document.querySelector(nav).getBoundingClientRect().height === 60, side)
  before = await count()
  await resize(desktop, side + ' a[href="#scheduled"]')
  await settled(side, 'The highlight on a wide screen')
  assert.equal(await count(), before)
  await slides('calendar', side, down)

  // Your account has no tab. From there the highlight fades in, in place, also
  // when the slide before it never got to its end.
  await slides('history', side, down)
  await p.evaluate(() => (location.hash = 'account'))
  await until('no tab to be current', (nav) =>
    !document.querySelector(nav + ' [aria-current]'), side)
  assert.equal(
    await p.evaluate(() => window.runs.at(-1).playState),
    'idle',
    'The slide goes on without its tab',
  )
  before = await count()
  await visit('history')
  assert.equal(await count(), before + 1)
  const fade = await at(side, 0)
  assert.ok(fade.own && fade.moving === 1 && fade.opacity === 0)
  same(fade.pill, fade.tab, 'The fade is not in place')
  const { opacity } = await at(side, 60)
  assert.ok(opacity > 0.3 && opacity < 0.8, 'Faded to ' + opacity)
  assert.equal(fade.timing.duration, 200)

  // Asking for less motion stops what moves already.
  await slides('create', side, down)
  before = await count()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await until('the slide to stop', () => window.runs.at(-1).playState === 'idle')
  for (const name of ['Expand sidebar', 'Collapse sidebar']) {
    await p.getByRole('button', { name }).click()
    assert.equal(await p.locator('.sidebar').evaluate((el) => el.getAnimations().length), 0)
  }
  await settled(side, 'The highlight without motion')
  await jumps('drafts', side, 'Less motion')
  await settled(side, 'The highlight without motion')
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await until('motion to be allowed', () =>
    !matchMedia('(prefers-reduced-motion: reduce)').matches)
  assert.equal(await count(), before)
  await slides('create', side, down)

  // A row of choices does the same, and its highlight takes the width of each.
  await visit('calendar')
  const choice = (name) => p.getByRole('button', { name, exact: true })
  const group = p.getByRole('group', { name: 'Calendar view' })
  // The view that was chosen last is saved.
  if ((await choice('Week').getAttribute('aria-pressed')) !== 'true')
    await choice('Week').click()
  const pill = group.locator('[aria-pressed=true] .pill')
  const box = async (what) => {
    const { x, y, width } = await what.boundingBox()
    return [x, y, width]
  }
  const seek = (time) =>
    p.evaluate((time) => (window.runs.at(-1).currentTime = time), time)
  for (const [from, to] of [['Week', 'Month'], ['Month', 'Week']]) {
    await p.evaluate(() => window.runs.forEach((run) => run.finish()))
    before = await count()
    const start = await box(choice(from))
    await choice(to).click()
    assert.equal(await count(), before + 1, to + ' did not slide once')
    const end = await box(choice(to))
    assert.ok(Math.abs(start[2] - end[2]) > 2)
    await seek(0)
    same(await box(pill), start, to + ' jumped')
    await seek(60)
    const [x, , width] = await box(pill)
    for (const [now, i] of [[x, 0], [width, 2]]) {
      const done = (now - start[i]) / (end[i] - start[i])
      assert.ok(done > 0.3 && done < 0.8, `${to} was at ${done} after 60ms`)
    }
    await seek(200)
    same(await box(pill), end, to + ' ended elsewhere')
  }
  await p.emulateMedia({ reducedMotion: 'reduce' })
  before = await count()
  await choice('Month').click()
  same(await box(pill), await box(choice('Month')), 'A choice without motion')
  assert.equal(await count(), before)
}
