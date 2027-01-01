// Tells Bing and the other search engines in IndexNow about every page in the
// live sitemap. Run it after a deploy that adds or changes one. The key isn't
// secret: the file with its name proves that the site is ours.
import { readdirSync } from 'node:fs'

const site = 'https://postdrop.stream'
const key = readdirSync(new URL('public', import.meta.url))
  .find((name) => /^[0-9a-f]{32}\.txt$/.test(name))
  .slice(0, -4)
const get = async (path) => {
  const r = await fetch(site + path)
  if (!r.ok) throw Error(`${path} answered ${r.status}`)
  return r.text()
}
if ((await get(`/${key}.txt`)).trim() !== key)
  throw Error('The key isn’t live yet. Deploy first.')
const urlList = [...(await get('/sitemap.xml')).matchAll(/<loc>([^<]+)/g)].map(
  (m) => m[1],
)
const r = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(site).host, key, urlList }),
})
// 202 means that they still have to look at the key.
if (!r.ok) throw Error(`IndexNow answered ${r.status}: ${await r.text()}`)
console.log(`Sent ${urlList.length} pages (${r.status})`)
