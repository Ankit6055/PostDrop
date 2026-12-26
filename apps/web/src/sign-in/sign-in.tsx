import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft } from 'lucide-react'
import { Brand, PlatformIcon } from '../shared/brand'
import { ThemeButton } from '../shared/theme'
import { PolicyLinks } from '../shared/page'
import './sign-in.css'

const googleLogo = (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
)

// The top of a film slate. Its arm claps shut when Google opens.
const sticks = (
  <svg className="sticks" viewBox="0 -44 460 190" aria-hidden="true">
    <defs>
      <pattern
        id="stripes"
        width="92"
        height="44"
        patternUnits="userSpaceOnUse"
      >
        <path d="M24 0h46L46 44H0Z" />
      </pattern>
    </defs>
    <g className="stick" transform="translate(0 102)">
      <rect x="1.5" y="1.5" width="457" height="44" />
      <rect x="1.5" y="1.5" width="457" height="44" fill="url(#stripes)" />
    </g>
    <g className="stick arm">
      <g transform="translate(0 100) scale(1 -1)">
        <rect x="14" y="0" width="444.5" height="44" rx="3" />
        <rect
          x="14"
          y="0"
          width="444.5"
          height="44"
          rx="3"
          fill="url(#stripes)"
        />
      </g>
    </g>
    <g className="hinge">
      <path d="M1.5 146V64q0-8 8-8h24l58 90Z" />
      <circle cx="22" cy="80" r="6" />
      <circle cx="22" cy="126" r="6" />
      <circle cx="56" cy="126" r="6" />
    </g>
  </svg>
)

type StartSignIn = () => Promise<string | undefined>

function SignIn({
  joining,
  failure,
  start,
}: {
  joining: boolean
  failure: string
  start: StartSignIn
}) {
  const [error, setError] = useState(failure)
  const [busy, setBusy] = useState(false)

  async function connect() {
    setError('')
    setBusy(true)
    const message = await start()
    if (message) {
      setError(message)
      setBusy(false)
    }
  }

  return (
    <section className="sign-in">
      <header>
        <Brand />
        <a href="/" className="home-link">
          <ArrowLeft /> Back home
        </a>
        <ThemeButton />
      </header>
      <div className={busy ? 'slate clapped' : 'slate'}>
        {sticks}
        <div className="board">
          <h1>{joining ? 'Create your studio' : 'Sign in to your studio'}</h1>
          <dl>
            <div>
              <dt>Roll</dt>
              <dd>One video</dd>
            </div>
            <div>
              <dt>Take 1</dt>
              <dd>
                <PlatformIcon name="instagram" /> Reel
              </dd>
            </div>
            <div>
              <dt>Take 2</dt>
              <dd>
                <PlatformIcon name="youtube" /> Short
              </dd>
            </div>
          </dl>
          <div className="action">
            {error && <p role="alert">{error}</p>}
            {/* Read before the button, which is how people agree. */}
            <p className="agree" id="agree">
              By continuing, you agree to PostDrop’s <PolicyLinks />, and to the{' '}
              <a
                className="link"
                href="https://www.youtube.com/t/terms"
                target="_blank"
                rel="noreferrer"
              >
                YouTube Terms of Service
              </a>
              .
            </p>
            <button
              className="google"
              aria-describedby="agree"
              disabled={busy}
              onClick={connect}
            >
              {googleLogo}
              {busy ? 'Opening Google…' : 'Continue with Google'}
            </button>
            <p>
              {joining
                ? 'Already have an account? This signs you in.'
                : 'New here? This creates your account too.'}{' '}
              You connect Instagram and YouTube later.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

export function mountSignIn(
  el: HTMLElement,
  joining: boolean,
  failure: string,
  start: StartSignIn,
) {
  createRoot(el).render(
    <SignIn joining={joining} failure={failure} start={start} />,
  )
}
