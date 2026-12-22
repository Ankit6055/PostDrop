import '@fontsource-variable/dm-sans'
import './style.css'
import { mountLanding } from './landing'
import { authClient } from './lib/auth-client.ts'

import { mountStudio } from './studio'
import { api } from './api'
type User = { id: string; name: string; email: string; createdAt: Date | string }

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
  account_not_linked:
    'This email belongs to an older PostDrop account that can’t use Google sign-in yet.',
}

function describeError(error: {
  code?: string
  message?: string
  status?: number
}): string {
  if (error.code && errorMessages[error.code]) return errorMessages[error.code]
  if (error.status === 429)
    return 'Too many attempts. Wait a minute, then try again.'
  return (
    error.message || 'Something went wrong on our side. Try again in a moment.'
  )
}

const googleLogo = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`

function renderAuth() {
  const failure = new URLSearchParams(location.search).get('error')
  if (location.pathname + location.search !== '/sign-in')
    history.replaceState(null, '', '/sign-in')

  app.innerHTML = `
    <section class="shell">
      ${wordmark}
      <div class="envelope">
        <h1>Sign in</h1>
        <p class="lede">Plan your Reels and Shorts. If you’re new here, this creates your account.</p>
        <p class="error" role="alert" hidden></p>
        <button class="secondary" type="button">${googleLogo}<span>Continue with Google</span></button>
      </div>
    </section>
  `

  const errorEl = app.querySelector<HTMLParagraphElement>('.error')!
  const button = app.querySelector<HTMLButtonElement>('.secondary')!
  const label = button.querySelector('span')!
  const showError = (message: string) => {
    errorEl.textContent = message
    errorEl.hidden = false
  }
  if (failure) showError(describeError({ code: failure }))

  button.addEventListener('click', async () => {
    errorEl.hidden = true
    button.disabled = true
    label.textContent = 'Opening Google…'
    // On success the client navigates to Google, which returns to '/'.
    const { error } = await authClient.signIn
      .social({
        provider: 'google',
        callbackURL: '/',
        errorCallbackURL: '/sign-in',
      })
      .catch(offline)
    if (!error) return sessionStorage.setItem('postdrop-signing-in', '1')
    button.disabled = false
    label.textContent = 'Continue with Google'
    showError(describeError(error))
  })
}

function renderAccount(user: User) {
  app.innerHTML = `
    <section class="shell">
      ${wordmark}
      <div class="envelope">
        <a href="/">Back to studio</a><h1 class="greeting"></h1>
        <dl class="details">
          <div><dt>Email</dt><dd data-field="email"></dd></div>
          <div><dt>Member since</dt><dd data-field="since"></dd></div>
        </dl>
        <p class="error" role="alert" hidden></p>
        <button class="secondary" type="button">Sign out</button>
        <button class="remove" type="button">Delete account</button>
      </div>
      <dialog class="review" aria-label="Delete account">
        <h2>Delete your account?</h2>
        <p>This permanently deletes your PostDrop account, drafts, videos, connected accounts and publishing history. Scheduled posts will not go out.</p>
        <p>Anything already published stays on Instagram and YouTube.</p>
        <label>Type <b>delete</b> to confirm
          <input name="confirm" autocomplete="off" autocapitalize="off" spellcheck="false">
        </label>
        <p class="error" role="alert" hidden></p>
        <div class="bar">
          <button class="secondary" type="button">Keep account</button>
          <button class="primary" type="button" disabled>Delete account</button>
        </div>
      </dialog>
    </section>
  `

  app.querySelector('.greeting')!.textContent = `Hi, ${user.name}`
  app.querySelector('[data-field="email"]')!.textContent = user.email
  app.querySelector('[data-field="since"]')!.textContent = new Date(
    user.createdAt,
  ).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  const button = app.querySelector<HTMLButtonElement>('.secondary')!
  const errorEl = app.querySelector<HTMLParagraphElement>('.error')!
  button.addEventListener('click', async () => {
    button.disabled = true
    button.textContent = 'Signing out…'
    const { error } = await authClient.signOut().catch(offline)
    if (error) {
      button.disabled = false
      button.textContent = 'Sign out'
      errorEl.textContent = describeError(error)
      errorEl.hidden = false
      return
    }
    localStorage.setItem('postdrop-session', crypto.randomUUID())
    renderAuth()
  })

  const dialog = app.querySelector('dialog')!
  const confirm = dialog.querySelector('input')!
  const remove = dialog.querySelector<HTMLButtonElement>('.primary')!
  const problem = dialog.querySelector<HTMLParagraphElement>('.error')!
  const ready = () =>
    (remove.disabled = confirm.value.trim().toLowerCase() !== 'delete')
  app.querySelector('.remove')!.addEventListener('click', () => {
    confirm.value = ''
    problem.hidden = true
    ready()
    dialog.showModal()
  })
  confirm.addEventListener('input', ready)
  dialog
    .querySelector('.secondary')!
    .addEventListener('click', () => dialog.close())
  remove.addEventListener('click', async () => {
    remove.disabled = true
    remove.textContent = 'Deleting…'
    problem.hidden = true
    try {
      await api('/users/' + user.id, undefined, 'DELETE')
      localStorage.setItem('postdrop-session', crypto.randomUUID())
      location.replace('/')
    } catch (e) {
      problem.textContent = (e as Error).message
      problem.hidden = false
      remove.textContent = 'Delete account'
      ready()
    }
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
  const { data, error } = await authClient
    .getSession()
    .catch(() => ({ data: null, error: true }))
  if (error)
    return location.pathname === '/' ? mountLanding(app) : renderUnavailable()
  if (data?.user) {
    if (sessionStorage.getItem('postdrop-signing-in')) {
      sessionStorage.removeItem('postdrop-signing-in')
      // Tell other tabs that the session changed.
      localStorage.setItem('postdrop-session', crypto.randomUUID())
    }
    if (location.hash === '#account') return renderAccount(data.user)
    if (location.pathname !== '/') history.replaceState(null, '', '/')
    return mountStudio(app, data.user.name)
  }
  if (location.pathname === '/sign-in' || location.pathname === '/sign-up')
    return renderAuth()
  mountLanding(app)
}

route()

// A restored snapshot may predate a sign-out in a different tab.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
window.addEventListener('storage', (event) => {
  if (event.key === 'postdrop-session') location.reload()
})
