import '@fontsource-variable/dm-sans'
import './style.css'
import { mountSignIn } from './sign-in/sign-in'
import { mountLanding } from './landing/landing'
import { authClient } from './lib/auth-client.ts'

import { mountStudio } from './studio/studio'
import { forget, release } from './shared/keep'
import { mountLegal } from './legal/legal'

// The auth client rejects when the network drops.
const offline = () => ({
  error: {
    message: 'Can’t reach PostDrop. Check your connection, then try again.',
  },
})

const app = document.querySelector<HTMLElement>('#app')!

const wordmark = `<a class="brand" href="/"><img src="/favicon.svg" alt="" width="36" height="36">PostDrop</a>`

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

function renderAuth() {
  const failure = new URLSearchParams(location.search).get('error')
  const joining = location.pathname === '/sign-up'
  if (location.search) history.replaceState(null, '', location.pathname)
  document.title = (joining ? 'Create your studio' : 'Sign in') + ' • PostDrop'

  const message = failure ? describeError({ code: failure }) : ''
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

function renderUnavailable() {
  app.innerHTML = `
    <section class="shell">
      ${wordmark}
      <div class="envelope">
        <h1>Can’t reach PostDrop</h1>
        <p class="lede">Check your connection, then try again.</p>
        <button class="primary" type="button">Try again</button>
      </div>
    </section>
  `
  app
    .querySelector<HTMLButtonElement>('.primary')!
    .addEventListener('click', route)
}

async function route() {
  // Policies stay readable without a session or a working API.
  if (['/privacy', '/terms'].includes(location.pathname))
    return mountLegal(app, location.pathname)
  const { data, error } = await authClient
    .getSession()
    .catch(() => ({ data: null, error: true }))
  if (error)
    return ['/', '/home'].includes(location.pathname)
      ? mountLanding(app)
      : renderUnavailable()
  if (data?.user) {
    if (sessionStorage.getItem('postdrop-signing-in')) {
      sessionStorage.removeItem('postdrop-signing-in')
      // Tell other tabs that the session changed.
      localStorage.setItem('postdrop-session', crypto.randomUUID())
    }
    // The studio lives at '/', so creators reach the home page here instead.
    if (location.pathname === '/home') return mountLanding(app, true)
    if (location.pathname !== '/') history.replaceState(null, '', '/')
    return mountStudio(app, data.user, async () => {
      const { error } = await authClient.signOut().catch(offline)
      return error ? describeError(error) : undefined
    })
  }
  if (location.pathname === '/sign-in' || location.pathname === '/sign-up')
    return renderAuth()
  mountLanding(app)
}

// Made-up data for finding layout problems. Built sites leave it out.
if (import.meta.env.DEV) (await import('./worst')).start()
void route()

// A restored snapshot may predate a sign-out in a different tab.
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return
  release()
  location.reload()
})
window.addEventListener('storage', (event) => {
  if (event.key !== 'postdrop-session') return
  if (event.newValue?.startsWith('ended')) forget()
  release()
  location.reload()
})
