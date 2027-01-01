import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft } from '../shared/icons'
import { Brand } from '../shared/brand'
import { ThemeButton } from '../shared/theme'
import { PolicyLinks } from '../shared/page'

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
  <svg
    className="block w-full overflow-visible stroke-(--print) stroke-3 sideways:hidden"
    viewBox="0 -44 460 190"
    aria-hidden="true"
  >
    <defs>
      <pattern
        id="stripes"
        width="92"
        height="44"
        patternUnits="userSpaceOnUse"
      >
        <path className="fill-(--print) stroke-none" d="M24 0h46L46 44H0Z" />
      </pattern>
    </defs>
    <g className="fill-(--board)" transform="translate(0 102)">
      <rect x="1.5" y="1.5" width="457" height="44" />
      <rect x="1.5" y="1.5" width="457" height="44" fill="url(#stripes)" />
    </g>
    <g className="origin-[22px_80px] -rotate-12 fill-(--board) transition-transform duration-450 ease-[cubic-bezier(0.3,1.4,0.5,1)] group-data-clapped:rotate-0 group-data-clapped:duration-130 group-data-clapped:ease-[cubic-bezier(0.6,0,1,0.6)]">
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
    <g className="fill-(--print)">
      <path className="fill-(--board)" d="M1.5 146V64q0-8 8-8h24l58 90Z" />
      <circle cx="22" cy="80" r="6" />
      <circle cx="22" cy="126" r="6" />
      <circle cx="56" cy="126" r="6" />
    </g>
  </svg>
)

// The sun rises behind the slate, and the person filming stands below it. The
// picture is as tall as --scene, which reaches every edge from there: the sun is
// 1.375 of that from its left, and the person's head 0.5625 from its top. The
// head goes to --head, clear of the slate, or out of view on a phone on its side,
// where there's no room below it. Below the picture, as when large text makes
// the page longer, the ground goes on.
const scene =
  "[--head:max(68svh,530px)] [--scene:max(100vw,122svh)] sideways:[--head:100svh] [--landscape:url('/daybreak.webp')] dark:[--landscape:url('/dusk.webp')] before:absolute before:inset-0 before:-z-1 before:bg-[#3a1710] before:bg-(image:--landscape) before:bg-size-[auto_var(--scene)] before:bg-position-[calc(50vw-1.375*var(--scene))_min(0px,calc(var(--head)-0.5625*var(--scene)))] before:bg-no-repeat dark:before:bg-[#120d0f] "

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
    <section
      className={
        scene +
        'relative isolate grid min-h-dvh grid-cols-1 grid-rows-[auto_1fr] bg-paper [--board:#fffdfa] [--google-ink:#fff] [--google:#131314] [--gutter:clamp(20px,5vw,96px)] [--print:#c8401a] dark:[--board:#1d1917] dark:[--google-ink:#1f1f1f] dark:[--google:#fff] dark:[--print:#f0774c]'
      }
    >
      <header className="flex flex-wrap items-center gap-3 px-(--gutter) py-6 upright:gap-2.25 upright:py-4 sideways:py-2.5">
        <Brand className="upright:text-[clamp(1.14rem,5vw,1.5rem)]" />
        <a
          href="/"
          aria-label="Back home"
          className="ml-auto size-10.5 justify-center rounded-full bg-surface text-ink"
        >
          <ArrowLeft />
        </a>
        <ThemeButton className="bg-surface text-ink" />
      </header>
      <div
        className="group mx-auto mb-[clamp(24px,100svh-510px,26svh)] w-[min(100%-2*var(--gutter),440px)] self-center sideways:mb-6 sideways:w-[min(100%-2*var(--gutter),400px)]"
        data-clapped={busy || undefined}
      >
        {sticks}
        <div className="-mt-px rounded-b-[10px] border-3 border-(--print) bg-(--board) text-center wrap-anywhere group-data-clapped:animate-clap sideways:rounded-[10px]">
          <h1 className="border-b-2 border-(--print) px-4.5 pt-4.5 pb-4 text-[clamp(1.6rem,7.4vw,2.2rem)] leading-[1.05] font-semibold tracking-[-0.05em] text-balance sideways:py-3 sideways:text-[1.6rem]">
            {joining ? 'Create your studio' : 'Sign in to your studio'}
          </h1>
          <div className="p-6 upright:p-4.5 sideways:px-4.5 sideways:py-3.5">
            {error && (
              <p
                role="alert"
                className="mb-4 rounded-md bg-tint px-3.5 py-2.75 text-[0.92rem] font-[550] text-pretty text-danger"
              >
                {error}
              </p>
            )}
            {/* Read before the button, which is how people agree. */}
            <p
              className="mb-3.5 text-[0.88rem] text-balance [&_a]:inline [&_a]:underline [&_a]:underline-offset-3"
              id="agree"
            >
              By continuing, you agree to PostDrop’s <PolicyLinks />.
            </p>
            <button
              className="min-h-14 w-full gap-3 rounded-full bg-(--google) px-5 py-3 text-[1.06rem] tracking-[-0.02em] text-(--google-ink) hover:enabled:text-(--google-ink) hover:enabled:shadow-[0_0_0_3px_var(--board),0_0_0_6px_var(--print)] disabled:opacity-80 slim:px-3 slim:text-[0.98rem] sideways:min-h-11.5"
              aria-describedby="agree"
              disabled={busy}
              onClick={connect}
            >
              {googleLogo}
              {busy ? 'Opening Google…' : 'Continue with Google'}
            </button>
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
  document.documentElement.dataset.signIn = ''
  createRoot(el).render(
    <SignIn joining={joining} failure={failure} start={start} />,
  )
}
