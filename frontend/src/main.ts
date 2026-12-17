import '@fontsource-variable/dm-sans'
import './style.css'
import { mountLanding } from './landing'
import { authClient } from './lib/auth-client.ts'

import { mountStudio } from './studio'
type Mode = 'sign-in' | 'sign-up'
type User = { name: string; email: string; createdAt: Date | string }

const app = document.querySelector<HTMLElement>('#app')!

const wordmark = `<a class="brand" href="/"><img src="/favicon.svg" alt="" width="36" height="36">PostDrop</a>`

// Known Better Auth error codes, rewritten to say what happened and what to do.
const errorMessages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD:
    'That email and password don’t match an account. Check them and try again.',
  USER_ALREADY_EXISTS:
    'An account with this email already exists. Sign in instead.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    'An account with this email already exists. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use a password with at least 8 characters.',
  PASSWORD_TOO_LONG: 'Use a password with at most 128 characters.',
  INVALID_EMAIL: 'Enter a valid email address, like name@example.com.',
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

function renderAuth(mode: Mode, prefillEmail = '') {
  if (location.pathname !== '/' + mode)
    history.replaceState(null, '', '/' + mode)
  const isSignUp = mode === 'sign-up'

  app.innerHTML = `
    <section class="shell">
      ${wordmark}
      <div class="envelope">
        <h1>${isSignUp ? 'Create your account' : 'Sign in'}</h1>
        <p class="lede">${isSignUp ? 'Start planning your Reels and Shorts.' : 'Pick up where you left off in your studio.'}</p>
        <form class="form"  novalidate>
          ${
            isSignUp
              ? `<label class="field">
                   <span>Name</span>
                   <input name="name" type="text" autocomplete="name" required />
                 </label>`
              : ''
          }
          <label class="field">
            <span>Email</span>
            <input name="email" type="email" autocomplete="email" inputmode="email" required />
          </label>
          <label class="field">
            <span>Password</span>
            <input
              name="password"
              type="password"
              autocomplete="${isSignUp ? 'new-password' : 'current-password'}"
              minlength="8"
              required
            />
            ${isSignUp ? '<small>At least 8 characters.</small>' : ''}
          </label>
          <p class="error" role="alert" hidden></p>
          <button class="primary" type="submit">${isSignUp ? 'Create account' : 'Sign in'}</button>
        </form>
      </div>
      <p class="switch">
        ${isSignUp ? 'Already have an account?' : 'New to PostDrop?'}
        <button class="link" type="button">${isSignUp ? 'Sign in' : 'Create an account'}</button>
      </p>
    </section>
  `

  const form = app.querySelector<HTMLFormElement>('form')!
  const errorEl = form.querySelector<HTMLParagraphElement>('.error')!
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!
  const emailInput = form.querySelector<HTMLInputElement>(
    'input[name="email"]',
  )!

  emailInput.value = prefillEmail
  ;(isSignUp
    ? form.querySelector<HTMLInputElement>('input[name="name"]')!
    : emailInput
  ).focus()

  app
    .querySelector<HTMLButtonElement>('.switch .link')!
    .addEventListener('click', () => {
      renderAuth(isSignUp ? 'sign-in' : 'sign-up', emailInput.value)
    })

  const showError = (message: string) => {
    errorEl.textContent = message
    errorEl.hidden = false
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    errorEl.hidden = true

    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')

    if (isSignUp && !name) return showError('Enter your name.')
    if (!email) return showError('Enter your email address.')
    if (!password) return showError('Enter your password.')
    if (isSignUp && password.length < 8)
      return showError(errorMessages.PASSWORD_TOO_SHORT)

    submit.disabled = true
    submit.textContent = isSignUp ? 'Creating account…' : 'Signing in…'

    const { error } = isSignUp
      ? await authClient.signUp.email({ name, email, password })
      : await authClient.signIn.email({ email, password })

    if (error) {
      submit.disabled = false
      submit.textContent = isSignUp ? 'Create account' : 'Sign in'
      showError(describeError(error))
      return
    }

    localStorage.setItem('postdrop-session', crypto.randomUUID())
    history.replaceState(null, '', '/')
    await route()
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
      </div>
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
    const { error } = await authClient.signOut()
    if (error) {
      button.disabled = false
      button.textContent = 'Sign out'
      errorEl.textContent = describeError(error)
      errorEl.hidden = false
      return
    }
    localStorage.setItem('postdrop-session', crypto.randomUUID())
    renderAuth('sign-in')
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
    if (location.hash === '#account') return renderAccount(data.user)
    if (location.pathname !== '/') history.replaceState(null, '', '/')
    return mountStudio(app, data.user.name)
  }
  if (location.pathname === '/sign-in' || location.pathname === '/sign-up')
    return renderAuth(location.pathname.slice(1) as Mode)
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
