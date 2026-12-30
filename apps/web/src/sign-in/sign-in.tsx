import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft } from 'lucide-react'
import { Brand, PlatformIcon } from '../shared/brand'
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

// The three columns stay on one line, however large the text is set.
const column =
  'px-3.5 pt-2.25 pb-3 not-first:border-l-2 not-first:border-(--print) first:pl-6 upright:px-3 upright:first:pl-4.5 slim:px-2.25 slim:first:pl-4.5 sideways:first:pl-4.5'
const take = 'text-[min(0.8rem,4vw)] font-semibold sideways:text-[min(0.8rem,max(13px,2.2vw))] text-accent'
const shot =
  'flex items-center gap-1.75 text-[min(1.12rem,5vw)] font-semibold tracking-[-0.03em] whitespace-nowrap text-headline slim:gap-1.25 slim:text-[min(0.98rem,5vw)] sideways:text-[min(1.12rem,max(18px,2.6vw))]'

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
    <section className="relative isolate grid min-h-dvh grid-cols-1 grid-rows-[auto_1fr] bg-paper [--board:#fffdfa] [--google-ink:#fff] [--google:#131314] [--gutter:clamp(20px,5vw,96px)] [--landscape:url('/daybreak.webp')] [--print:#c8401a] before:absolute before:inset-0 before:-z-1 before:[background:var(--landscape)_74%_54%/cover_no-repeat] dark:[--board:#1d1917] dark:[--google-ink:#1f1f1f] dark:[--google:#fff] dark:[--landscape:url('/dusk.webp')] dark:[--print:#f0774c] upright:before:top-auto upright:before:h-[max(46svh,330px)] upright:before:bg-[position:88%_100%] upright:before:[mask-image:linear-gradient(transparent,black_30%)] sideways:before:top-0 sideways:before:h-auto sideways:before:bg-[position:74%_54%] sideways:before:[mask-image:none]">
      <header className="flex flex-wrap items-center gap-3 px-(--gutter) py-6 upright:gap-2.25 upright:py-4 sideways:py-2.5">
        <Brand className="upright:text-[clamp(1.14rem,5vw,1.5rem)]" />
        <a
          href="/"
          className="ml-auto min-h-10.5 rounded-full bg-surface px-4.5 text-[0.94rem] font-[550] tracking-[-0.02em] upright:gap-1.25 upright:px-3.5 upright:text-[0.86rem]"
        >
          <ArrowLeft className="slim:hidden" /> Back home
        </a>
        <ThemeButton className="bg-surface text-ink" />
      </header>
      <div
        className="group mb-[clamp(32px,9svh,96px)] ml-[clamp(20px,8vw,132px)] w-[min(40vw,460px)] self-center upright:mx-auto upright:mt-[clamp(0px,3svh,60px)] upright:mb-47.5 upright:w-[min(100%-2*var(--gutter),460px)] upright:self-start sideways:mt-0 sideways:mr-0 sideways:mb-6 sideways:ml-(--gutter) sideways:w-[min(100%-2*var(--gutter),clamp(320px,50vw,420px))]"
        data-clapped={busy || undefined}
      >
        {sticks}
        <div className="-mt-px rounded-b-[10px] border-3 border-(--print) bg-(--board) wrap-anywhere group-data-clapped:animate-clap sideways:rounded-[10px]">
          <h1 className="px-6 pt-5.5 pb-5 text-[clamp(1.9rem,2.9vw,2.5rem)] leading-[1.05] font-semibold tracking-[-0.05em] text-balance upright:px-4.5 upright:pt-4.5 upright:pb-4 upright:text-[clamp(1.7rem,8.2vw,2.5rem)] sideways:px-4.5 sideways:py-3 sideways:text-[1.6rem]">
            {joining ? 'Create your studio' : 'Sign in to your studio'}
          </h1>
          <dl className="grid grid-cols-[1.25fr_1fr_1fr] border-y-2 border-(--print)">
            <div className={column}>
              <dt className={take}>Roll</dt>
              <dd className={shot}>One video</dd>
            </div>
            <div className={column}>
              <dt className={take}>Take 1</dt>
              <dd className={shot}>
                <PlatformIcon name="instagram" className="size-5" /> Reel
              </dd>
            </div>
            <div className={column}>
              <dt className={take}>Take 2</dt>
              <dd className={shot}>
                <PlatformIcon name="youtube" className="size-5" /> Short
              </dd>
            </div>
          </dl>
          <div className="px-6 pt-5.5 pb-5 upright:p-4.5 sideways:px-4.5 sideways:py-3.5">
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
              className="mb-3.5 text-[0.88rem] text-pretty [&_a]:inline [&_a]:underline [&_a]:underline-offset-3"
              id="agree"
            >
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
              className="min-h-14 w-full gap-3 rounded-full bg-(--google) px-5 py-3 text-[1.06rem] tracking-[-0.02em] text-(--google-ink) hover:enabled:text-(--google-ink) hover:enabled:shadow-[0_0_0_3px_var(--board),0_0_0_6px_var(--print)] disabled:opacity-80 slim:px-3 slim:text-[0.98rem] sideways:min-h-11.5"
              aria-describedby="agree"
              disabled={busy}
              onClick={connect}
            >
              {googleLogo}
              {busy ? 'Opening Google…' : 'Continue with Google'}
            </button>
            <p className="mt-3.5 text-[0.88rem] text-pretty">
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
