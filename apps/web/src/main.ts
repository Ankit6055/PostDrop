import '@fontsource-variable/dm-sans'
import './style.css'
import { forgetAll, release } from './shared/keep'
import { whenIdle } from './shared/idle'
import { erase, lastUser, rememberUser, stopKeeping } from './shared/last'

// The auth client rejects when the network drops.
const offline = () => ({
  error: {
    message: 'Can’t reach PostDrop. Check your connection, then try again.',
  },
})

const app = document.querySelector<HTMLElement>('#app')!
// From here on, whoever asks for a file knows what to do without it.
removeEventListener('error', missed, true)
// Only crawlers and browsers without JavaScript need the text in index.html.
app.replaceChildren()

const wordmark = `<a class="brand mb-7 text-[1.9rem]" href="/"><img src="/favicon.svg" alt="" width="36" height="36">PostDrop</a>`

// Error codes from Better Auth, in responses or in ?error= after Google returns.
const errorMessages: Record<string, string> = {
  PROVIDER_NOT_FOUND: 'Google sign-in isn’t available yet. Try again later.',
  access_denied: 'Google sign-in was canceled. Try again when you’re ready.',
  session_ended: 'Your session ended. Sign in again to continue.',
  account_not_linked:
    'This email belongs to an older PostDrop account that can’t use Google sign-in yet.',
}

function describeError(error: {
  code?: string
  message?: string
  status?: number
}): string {
  if (error.code && Object.hasOwn(errorMessages, error.code))
    return errorMessages[error.code]
  if (error.status === 429)
    return 'Too many attempts. Wait a minute, then try again.'
  return (
    error.message || 'Something went wrong on our side. Try again in a moment.'
  )
}

async function renderAuth(
  authClient: (typeof import('./lib/auth-client.ts'))['authClient'],
  signInMod?: Promise<typeof import('./sign-in/sign-in')>,
) {
  const failure = new URLSearchParams(location.search).get('error')
  const joining = location.pathname === '/sign-up'
  if (location.search) history.replaceState(null, '', location.pathname)
  document.title = (joining ? 'Create your studio' : 'Sign in') + ' • PostDrop'

  const message = failure ? describeError({ code: failure }) : ''
  const { mountSignIn } = await (signInMod ?? import('./sign-in/sign-in'))
  // While they choose their Google account.
  settleIn()
  mountSignIn(app, joining, message, async () => {
    sessionStorage.setItem('postdrop-signing-in', '1')
    // On success the client navigates to Google, which returns to '/'.
    const { error } = await authClient.signIn
      .social({
        provider: 'google',
        callbackURL: '/',
        errorCallbackURL: location.pathname,
      })
      .catch(offline)
    if (!error) return
    sessionStorage.removeItem('postdrop-signing-in')
    return describeError(error)
  })
}

function renderUnavailable(retry: () => void) {
  app.innerHTML = `
    <section class="mx-auto flex min-h-svh w-[min(100%-36px,440px)] flex-col items-center justify-center py-9.5 text-center">
      ${wordmark}
      <div class="w-full rounded-[26px] border border-line bg-surface p-[clamp(24px,5vw,38px)] text-left wrap-anywhere shadow-float">
        <h1 class="text-[clamp(1.6rem,5vw,2rem)]">Can’t reach PostDrop</h1>
        <p class="mt-2.5 mb-6">Check your connection, then try again.</p>
        <button class="primary mt-1.5 w-full" type="button">Try again</button>
      </div>
    </section>
  `
  app
    .querySelector<HTMLButtonElement>('.primary')!
    .addEventListener('click', retry)
}

function isSigningIn() {
  try {
    return !!sessionStorage.getItem('postdrop-signing-in')
  } catch {
    return false
  }
}
// Whether someone signed in here before, or is on the way back from Google.
function hasSessionHint() {
  try {
    return (
      localStorage.getItem('postdrop-signed-in') === '1' || isSigningIn()
    )
  } catch {
    return false
  }
}
function setSessionHint(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem('postdrop-signed-in', '1')
    else {
      localStorage.removeItem('postdrop-signed-in')
      erase()
    }
  } catch {
    // Storage may be blocked.
  }
}

// Keeps the files of the studio here from now on, for the next time it opens.
function settleIn() {
  if (!('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  whenIdle(async () => {
    try {
      if (import.meta.env.PROD) await serviceWorker.register('/sw.js')
      // One of a build that ran at this address would hide later changes.
      else for (const old of await serviceWorker.getRegistrations()) await old.unregister()
    } catch {
      // Without it, the studio opens over the network as before.
    }
  })
}

async function signOut() {
  const { authClient } = await import('./lib/auth-client.ts')
  const { error } = await authClient.signOut().catch(offline)
  if (!error) setSessionHint(false)
  return error ? describeError(error) : undefined
}

async function route() {
  const path = location.pathname
  const isAuthPage = path === '/sign-in' || path === '/sign-up'
  // Overlap likely route bundle download with the session check.
  const studioMod =
    !isAuthPage && path !== '/home' && hasSessionHint()
      ? import('./studio/studio')
      : undefined
  const landingMod =
    !isAuthPage && !studioMod ? import('./landing/landing') : undefined
  const signInMod = isAuthPage ? import('./sign-in/sign-in') : undefined

  // Someone who hasn't signed in here sees the home page right away. If they
  // turn out to have a session, the page they should get replaces it below.
  const early =
    landingMod && !hasSessionHint()
      ? (await landingMod).mountLanding(app)
      : undefined

  // Someone who was here before gets the studio as they left it. It asks for
  // everything again, and leads to signing in if the session is over. What an
  // address asks for, such as the way back from connecting an account, needs the
  // new answers.
  const known =
    studioMod && path === '/' && !location.search && !isSigningIn()
      ? lastUser()
      : undefined
  const update =
    known && (await studioMod!).mountStudio(app, known, signOut)
  if (update) settleIn()

  const { authClient } = await import('./lib/auth-client.ts')
  const { data, error } = await authClient
    .getSession()
    .catch(() => ({ data: null, error: true }))
  if (update) {
    if (!data?.user) return
    if (data.user.id === known!.id) {
      update(data.user)
      rememberUser(data.user, data.session?.expiresAt)
      return
    }
    // Someone else signed in from another tab.
    erase()
    release()
    return location.reload()
  }
  if (error) {
    if (early) return
    if (path === '/' || path === '/home') {
      const { mountLanding } = await (landingMod ?? import('./landing/landing'))
      return mountLanding(app)
    }
    return renderUnavailable(start)
  }
  if (data?.user) {
    early?.unmount()
    setSessionHint(true)
    rememberUser(data.user, data.session?.expiresAt)
    if (sessionStorage.getItem('postdrop-signing-in')) {
      sessionStorage.removeItem('postdrop-signing-in')
      // Tell other tabs that the session changed.
      localStorage.setItem('postdrop-session', crypto.randomUUID())
    }
    // The studio lives at '/', so creators reach the home page here instead.
    if (path === '/home') {
      const { mountLanding } = await (landingMod ?? import('./landing/landing'))
      return mountLanding(app, true)
    }
    if (path !== '/') history.replaceState(null, '', '/')
    const { mountStudio } = await (studioMod ?? import('./studio/studio'))
    mountStudio(app, data.user, signOut)
    return settleIn()
  }
  setSessionHint(false)
  if (early) return
  if (isAuthPage) return renderAuth(authClient, signInMod)
  const { mountLanding } = await (landingMod ?? import('./landing/landing'))
  mountLanding(app)
}

// A part of the app that didn't load may load with the page.
function start() {
  route().catch((e) => {
    if (renew()) return
    renderUnavailable(() => location.reload())
    reportError(e)
  })
}

// Safari shows a focus ring on what a dialog or a page focuses by itself, even
// after a tap. style.css hides rings until someone uses the keyboard.
const root = document.documentElement
addEventListener(
  'pointerdown',
  () => {
    if (!('pointer' in root.dataset)) root.dataset.pointer = ''
  },
  { capture: true, passive: true },
)
addEventListener(
  'keydown',
  (e) => {
    if (!e.metaKey && !e.ctrlKey && !e.altKey && 'pointer' in root.dataset)
      delete root.dataset.pointer
  },
  { capture: true, passive: true },
)

// Made-up data for finding layout problems. The live site leaves it out.
if (import.meta.env.DEV || import.meta.env.PREVIEW)
  (await import('./worst')).start()
start()

// A restored snapshot may predate a sign-out in a different tab.
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return
  release()
  location.reload()
})
window.addEventListener('storage', (event) => {
  if (event.key !== 'postdrop-session') return
  if (event.newValue?.startsWith('ended')) {
    forgetAll()
    stopKeeping()
  }
  release()
  location.reload()
})
