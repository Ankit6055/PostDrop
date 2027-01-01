// The tab bar of phones: each tab goes back to where its view was left, and the
// tab of the open view goes up to its top. Links open a view at its top. The bar
// is drawn smaller on the way down a page, and gets its size back on the way up.

// Needs a page of a context that is signed in.
export async function checkPlaces(p, url) {
  await p.setViewportSize({ width: 390, height: 500 })
  await p.goto(url + '#create')
  const bar = p.getByRole('navigation', { name: 'Studio' })
  const tab = (name) => bar.getByRole('link', { name }).click()
  const scroll = (top) =>
    p.evaluate((top) => scrollTo({ top, behavior: 'instant' }), top)
  const at = async (top, what) => {
    try {
      await p.waitForFunction((top) => Math.abs(scrollY - top) < 1, top)
    } catch (cause) {
      const now = await p.evaluate(() => scrollY)
      throw new Error(`${what} is at ${now}, not ${top}`, { cause })
    }
  }
  await p.locator('.composer').waitFor()
  await scroll(300)
  await tab(/^Calendar/)
  // The one that was chosen last is saved. Late in a week, its list would be too
  // short to scroll.
  await p.getByRole('button', { name: 'Month', exact: true }).click()
  await p.locator('.month').waitFor()
  await at(0, 'A view that opens for the first time')
  await scroll(60)
  await tab(/^Create/)
  await at(300, 'Create, from its tab')
  await tab(/^Calendar/)
  await at(60, 'The calendar, from its tab')
  await tab(/^Calendar/)
  await at(0, 'The calendar, from its own tab')
  await p.evaluate(() => (location.hash = 'create'))
  await bar.locator('a[href="#create"][aria-current]').waitFor()
  await at(0, 'Create, from a link')

  const is = async (height, what) => {
    const size = () =>
      p.evaluate(() => document.querySelector('.sidebar nav').getBoundingClientRect().height)
    try {
      await p.waitForFunction(
        (height) =>
          Math.abs(document.querySelector('.sidebar nav').getBoundingClientRect().height - height) < 0.1,
        height,
      )
    } catch (cause) {
      throw new Error(`${what}: the bar is ${await size()} high, not ${height}`, { cause })
    }
  }
  // One at a time, as a finger does it.
  const move = async (...tops) => {
    for (const top of tops) {
      await scroll(top)
      await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    }
  }
  const full = 60
  const small = full * 0.86
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await move(10, 30)
  await is(full, 'Barely down')
  await move(60, 100)
  await is(small, 'Down')
  await move(95, 98, 92)
  await is(small, 'A trembling finger')
  await move(80)
  await is(full, 'Up')
  await move(200)
  await is(small, 'Down again')
  await tab(/^Calendar/)
  await is(full, 'Another view')
  await tab(/^Create/)
  await at(200, 'Create, from its tab')
  await is(full, 'A view that went back to its place')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await move(210, 300)
  await is(full, 'Less motion')
}
