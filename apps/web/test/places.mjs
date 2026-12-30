// The tab bar of phones: each tab goes back to where its view was left, and the
// tab of the open view goes up to its top. Links open a view at its top.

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
  // The one that was chosen last is saved.
  await p.getByRole('button', { name: 'Week', exact: true }).click()
  await p.locator('.agenda').waitFor()
  await at(0, 'A view that opens for the first time')
  await scroll(120)
  await tab(/^Create/)
  await at(300, 'Create, from its tab')
  await tab(/^Calendar/)
  await at(120, 'The calendar, from its tab')
  await tab(/^Calendar/)
  await at(0, 'The calendar, from its own tab')
  await p.evaluate(() => (location.hash = 'create'))
  await bar.locator('a[href="#create"][aria-current]').waitFor()
  await at(0, 'Create, from a link')
}
