import '@fontsource-variable/dm-sans'
import './style.css'
import { mountSignIn } from './sign-in'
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
  if (location.pathname + location.search !== '/sign-in')
    history.replaceState(null, '', '/sign-in')

  mountSignIn(app, failure ? describeError({ code: failure }) : '', async () => {
    // On success the client navigates to Google, which returns to '/'.
    const { error } = await authClient.signIn
      .social({
        provider: 'google',
        callbackURL: '/',
        errorCallbackURL: '/sign-in',
      })
      .catch(offline)
    if (error) return describeError(error)
    sessionStorage.setItem('postdrop-signing-in', '1')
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
