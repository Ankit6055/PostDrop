// Keeps the studio's own files in the browser, so that it opens at once, and also
// without a connection. offline.ts puts the names in. Nothing that belongs to a
// creator is in here: the API and the videos never pass through.
const version = '__VERSION__'
const files = __FILES__
const name = 'app-' + version

async function install() {
  const cache = await caches.open(name)
  await cache.addAll(files)
  // During a deploy the old and the new version both answer for a moment. A page
  // that names other files than these would be blank without a connection.
  const page = await fetch('/', { cache: 'no-store' })
  if (!page.ok || !(await page.clone().text()).includes(files[0]))
    throw Error('Another version is on its way')
  await cache.put('/', page)
  await self.skipWaiting()
}

// A tab that is still open may yet ask for a file of the version before.
async function tidy() {
  const mine = (await caches.keys()).filter((key) => key.startsWith('app-'))
  await Promise.all(mine.slice(0, -2).map((key) => caches.delete(key)))
}

async function page(request) {
  const cache = await caches.open(name)
  const kept = await cache.match('/')
  if (!kept) return fetch(request)
  // Opening the app is instant, and a new version is there the next time. Loading
  // the page again gets it now, if the connection is any good.
  const again = request.cache === 'no-cache' || request.cache === 'reload'
  if (!again) return kept
  const late = new Promise((resolve) => setTimeout(resolve, 4000, kept))
  return Promise.race([fetch(request).catch(() => kept), late])
}

const file = async (request) => (await caches.match(request)) ?? fetch(request)

self.addEventListener('install', (event) => {
  // Where the browser can do it, the API isn't even asked about here.
  try {
    event.addRoutes({ condition: { urlPattern: '/api/*' }, source: 'network' })
  } catch {
    // The handler below leaves it alone too.
  }
  event.waitUntil(install())
})
self.addEventListener('activate', (event) => event.waitUntil(tidy()))
self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== location.origin) return
  if (request.mode === 'navigate') {
    if (pathname === '/') event.respondWith(page(request))
  } else if (pathname.startsWith('/static/') || pathname === '/favicon.svg')
    event.respondWith(file(request))
})
