// Looks for what keeps people from using a page: text too faint to read, and
// controls that a screen reader can't name or a keyboard can't reach.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const source = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
)
// Resolves to a line for each problem, in the themes that the page has.
export async function barriers(p, themes = ['dark', 'light']) {
  if (!(await p.evaluate(() => 'axe' in window))) {
    await p.evaluate(source)
    // The switch for the made-up data covers what is below it.
    await p.evaluate(() => document.querySelector('#data-toggle')?.remove())
    // A color on its way to another one isn't the one people read.
    await p.addStyleTag({
      content: '*,::before,::after{transition:none!important;animation:none!important}',
    })
  }
  const was = await p.evaluate(() => document.documentElement.dataset.theme)
  const found = []
  for (const theme of themes)
    found.push(
      ...(await p.evaluate(async (theme) => {
        document.documentElement.dataset.theme = theme
        await new Promise(requestAnimationFrame)
        const { violations } = await window.axe.run(document, {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
          resultTypes: ['violations'],
          // Still an experiment of axe's, which takes "Drafts, 1 saved" for
          // another name than "Drafts 1".
          rules: { 'label-content-name-mismatch': { enabled: false } },
        })
        return violations.flatMap((v) =>
          v.nodes.map((node) => {
            const why = node.failureSummary.split('\n').slice(1).join(' ').trim()
            return `${theme}, ${v.id}: ${node.target.join(' ')} ${why}`
          }),
        )
      }, theme)),
    )
  await p.evaluate((theme) => (document.documentElement.dataset.theme = theme), was)
  return found
}
