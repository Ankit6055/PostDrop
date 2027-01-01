import { ThemeButton } from '../shared/theme'
import { Film } from './film'
import { Headline, Posts } from './hero'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ChevronRight,
  Check,
  Clapperboard,
  CircleCheck,
  CloudUpload,
  Clock,
  Menu,
  Pause,
  Play,
  Plus,
  RefreshCw,
  X,
} from '../shared/icons'
import { Brand, PlatformIcon } from '../shared/brand'

const wrap = 'mx-auto w-[min(88%,1180px)] max-[1081px]:w-[91%] '
// Larger on a large monitor, where the scene above is too.
const grown = 'min-[2200px]:[zoom:1.25] min-[3200px]:[zoom:1.7] '
const section = grown + 'scroll-mt-6 py-[clamp(68px,7vw,110px)] '
const title =
  'text-[clamp(32px,3.65vw,52px)] font-[620] tracking-[-0.05em] '
const tile =
  'flex min-w-0 items-center gap-3.25 rounded-[17px] border border-line bg-surface p-3.75 shadow-lift max-[1081px]:gap-2.5 max-[1081px]:p-3 '
const tileName =
  'block text-[0.94rem] font-[720] tracking-[-0.025em] max-[1081px]:text-[0.87rem] '
const tileNote =
  'mt-0.5 flex items-center gap-1.25 font-medium max-[1081px]:text-[0.76rem] '

const clips = [
  {
    place: 'Amalfi Coast',
    caption: 'A morning in Positano',
    title: 'A day on the Amalfi Coast',
    ig: '10:30 AM',
    yt: '4:00 PM',
    length: '0:18',
  },
  {
    place: 'Alpine lakes',
    caption: 'First light in the Dolomites',
    title: 'My favorite sunrise hike in Italy',
    ig: '9:00 AM',
    yt: '6:00 PM',
    length: '0:24',
  },
  {
    place: 'Pacific sunset',
    caption: 'Golden hour by the Pacific',
    title: 'Sunset spots in California',
    ig: '5:30 PM',
    yt: '8:00 PM',
    length: '0:36',
  },
]
function TimeCard({
  ig = false,
  time,
  dense = false,
}: {
  ig?: boolean
  time: string
  // Inside the example, which has less room on a phone.
  dense?: boolean
}) {
  return (
    <div
      className={
        tile +
        (dense
          ? 'small:gap-1.75 small:rounded-[10px] small:p-1.75'
          : 'w-[min(100%,280px)]')
      }
    >
      <PlatformIcon
        name={ig ? 'instagram' : 'youtube'}
        className={dense ? 'size-6 max-[1081px]:size-7' : 'size-8.5 max-[1081px]:size-7'}
      />
      <div>
        <b className={tileName + (dense ? 'small:text-[11px]' : '')}>
          {ig ? 'Instagram Reels' : 'YouTube Shorts'}
        </b>
        <small className={tileNote + (dense ? 'small:text-[10px]' : '')}>
          <Clock className="size-3.25" />
          Today, {time}
        </small>
      </div>
      <CircleCheck
        className={'ml-auto ' + (dense ? 'small:hidden' : '')}
        fill="var(--success)"
        stroke="var(--surface)"
      />
    </div>
  )
}
const steps = [
  {
    label: 'Upload',
    summary:
      'Preview your MP4 or MOV and save it as a draft for both platforms.',
    title: 'Upload your video once',
    text: 'Choose an MP4 or MOV and preview it in your browser. Save a draft and come back when you’re ready.',
  },
  {
    label: 'Customize',
    summary:
      'Write a caption for your Reel and a separate title and description for your Short.',
    title: 'Make each post its own',
    text: 'Write a Reel caption. Give your Short a title and description, then choose its visibility and audience.',
  },
  {
    label: 'Schedule',
    summary:
      'Post now or schedule each platform separately. Track both from your dashboard.',
    title: 'Choose two start times',
    text: 'Publish now or set a different time for each platform. Follow both posts from your dashboard.',
  },
]
// The two at the back lean away from the one in front.
const behind =
  'translate-x-[calc(var(--side)*54%)] translate-y-[7%] rotate-[calc(var(--side)*12deg)] scale-85 hover:translate-x-[calc(var(--side)*61%)] hover:translate-y-[4%] hover:rotate-[calc(var(--side)*13deg)] hover:scale-88 focus-visible:translate-x-[calc(var(--side)*61%)] focus-visible:translate-y-[4%] focus-visible:rotate-[calc(var(--side)*13deg)] focus-visible:scale-88'
const places = [
  'z-1',
  '[--side:1] ' + behind,
  '[--side:-1] ' + behind,
]
function ClipPreview({
  step,
  clip,
  select,
  openTour,
}: {
  step: number
  clip: number
  select: (index: number) => void
  openTour: () => void
}) {
  const current = clips[clip]
  const destinations = [
    {
      name: 'instagram',
      field: 'Reel caption',
      text: current.caption,
      platform: 'Instagram Reels',
      time: current.ig,
    },
    {
      name: 'youtube',
      field: 'Short title',
      text: current.title,
      platform: 'YouTube Shorts',
      time: current.yt,
    },
  ] as const
  return (
    <div className="@container relative isolate aspect-[1.13] w-full before:absolute before:inset-[1%_-8%_0] before:[background:radial-gradient(circle,var(--accent)_1px,transparent_1.3px)_50%_50%/6px_6px] before:[mask-image:radial-gradient(ellipse_closest-side,black_20%,transparent_100%)] before:opacity-52 max-sm:aspect-square">
      <div role="group" aria-label="Choose a sample video">
        {clips.map((sample, i) => {
          const offset = (i - clip + clips.length) % clips.length
          const action =
            i === clip ? 'Watch demo with ' + sample.place : sample.place
          return (
            <button
              key={sample.place}
              className={
                'group absolute top-0 left-[29%] block h-[82%] w-[42%] rounded-[4.4cqw] border-[length:max(3px,0.9cqw)] border-surface bg-line bg-size-[300%_auto] shadow-[0_2px_5px_#00000014,0_14px_30px_#0000001f] transition-transform duration-450 ease-[cubic-bezier(0.2,0.7,0.25,1)] max-sm:h-4/5 still photo' +
                i +
                ' ' +
                places[offset]
              }
              aria-label={action}
              title={action}
              onClick={i === clip ? openTour : () => select(i)}
            >
              <span
                aria-hidden="true"
                className={
                  'absolute top-[2.4cqw] left-[2.4cqw] flex items-center gap-[0.45em] rounded-[32px] bg-[#08090aa6] px-[0.74em] py-[0.28em] text-[clamp(11px,2.15cqw,14px)] text-white tabular-nums group-hover:bg-action group-focus-visible:bg-action ' +
                  (offset ? 'invisible' : '')
                }
              >
                <Play className="size-[0.82em]" fill="currentColor" />
                {sample.length}
              </span>
            </button>
          )
        })}
      </div>
      <div
        className="absolute bottom-0 left-1/2 z-2 w-[min(90%,max(60%,310px))] -translate-x-1/2 rounded-[clamp(15px,3.3cqw,22px)] bg-surface p-[clamp(16px,3.6cqw,24px)] text-left text-[clamp(15px,2.9cqw,18px)] tracking-[-0.025em] shadow-float max-sm:w-[min(95%,310px)]"
        aria-live="polite"
        aria-atomic="true"
      >
        <div key={step + '-' + clip} className="animate-arrive">
          {step === 0 ? (
            <>
              <div className="flex items-center gap-[0.55em]">
                <Clapperboard className="size-[1.35em] text-accent" />
                <b>{current.place.toLowerCase().replaceAll(' ', '-')}.mp4</b>
                <CircleCheck
                  className="ml-auto size-[1.4em] text-accent"
                  fill="var(--success)"
                  stroke="var(--surface)"
                />
              </div>
              <div className="my-[1em] h-1.25 origin-left animate-fill rounded-lg bg-action" />
              <div className="flex items-center gap-[0.55em] text-[0.84em] font-[520] text-muted">
                <PlatformIcon name="instagram" className="size-[1.4em]" />
                <PlatformIcon
                  name="youtube"
                  className="ml-[-0.36em] size-[1.4em]"
                />
                Ready for both platforms
              </div>
            </>
          ) : (
            <div className="text-[0.86em] leading-[1.32]">
              {destinations.map(({ name, field, text, platform, time }) => (
                <div
                  key={name}
                  className="flex items-center gap-[0.55em] not-first:mt-[0.75em] not-first:border-t not-first:border-line not-first:pt-[0.75em]"
                >
                  <PlatformIcon name={name} className="size-[1.95em]" />
                  <div>
                    <small className="mb-0.5 block">
                      {step === 1 ? field : platform}
                    </small>
                    <b className="font-[620]">
                      {step === 1 ? text : 'Today, ' + time}
                    </b>
                  </div>
                  {step === 2 && (
                    <Clock className="ml-auto size-[1.4em] text-accent" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
const field =
  'flex items-center gap-1.75 text-[0.9rem] font-[620] text-accent small:text-xs '
function Example({ index, clip = 1 }: { index: number; clip?: number }) {
  const c = clips[clip]
  return (
    <div
      className="my-5.5 flex w-full animate-arrive items-center gap-[5%] rounded-[22px] bg-main p-[4%] inset-ring inset-ring-line [animation-duration:0.4s] small:rounded-[15px]"
      key={index}
    >
      <div
        className={'still aspect-1/2 w-[33%] rounded-[14px] photo' + clip}
      />
      <div className="grid min-w-0 flex-1 gap-2.5 tracking-[-0.02em] small:gap-1.25 small:text-[0.8rem]">
        {index === 0 ? (
          <>
            <CloudUpload className="text-accent" />
            <b>{c.place.toLowerCase().replaceAll(' ', '-')}.mp4</b>
            <span className={field + 'mt-2.5 h-1.5 rounded-[5px] bg-accent'} />
            <small className="flex items-center gap-1.75 text-[0.9rem] font-[620] text-success small:text-xs">
              <Check /> Ready for both platforms
            </small>
          </>
        ) : index === 1 ? (
          <>
            <span className={field}>
              <PlatformIcon name="instagram" className="size-6" /> Reel caption
            </span>
            <b>{c.caption}</b>
            <span className={field + 'mt-2.5'}>
              <PlatformIcon name="youtube" className="size-6" /> Short title
            </span>
            <b>{c.title}</b>
          </>
        ) : (
          <>
            <TimeCard ig dense time={c.ig} />
            <TimeCard dense time={c.yt} />
          </>
        )}
      </div>
    </div>
  )
}
const control = 'min-h-9 small:text-[14px] '
function Tour({ close, clip }: { close: () => void; clip: number }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [step, go] = useState(0)
  const [playing, play] = useState(
    !matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  useEffect(() => {
    if (!playing) return
    const id = setTimeout(() => (step === 2 ? play(false) : go(step + 1)), 4500)
    return () => clearTimeout(id)
  }, [step, playing])
  return (
    // A click beside it closes it, as Escape and its button do.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-label="Product tour"
      className="m-auto w-[min(560px,94%)] rounded-[26px] bg-surface text-ink shadow-float backdrop:bg-[#00000073] backdrop:[backdrop-filter:blur(8px)] dark:backdrop:bg-[#000000a8]"
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close()
      }}
    >
      <div className="p-[clamp(18px,4vw,32px)]">
        <div className="bar small:gap-2">
          <b>PostDrop tour</b>
          <button
            className={control}
            aria-label="Close tour" onClick={() => ref.current?.close()}>
            <X />
          </button>
        </div>
        <Example index={step} clip={clip} />
        <h2 className="text-[1.65rem] font-[530]">{steps[step].title}</h2>
        <p className="mt-3 mb-5.5 min-h-[4.95em] leading-[1.65]">
          {steps[step].text}
        </p>
        <div className="bar small:gap-2">
          <button
            className={control}
            onClick={() => {
              if (!playing && step === 2) go(0)
              play(!playing)
            }}
          >
            {playing ? <Pause /> : <Play />}
            {playing ? 'Pause' : step === 2 ? 'Replay' : 'Play'}
          </button>
          <div className="carousel flex items-center justify-center gap-px">
            {steps.map((s, i) => (
              <button
                key={i}
                className="group h-8.5 min-h-9 w-4.5 text-muted hover:text-accent aria-pressed:w-7 small:text-[14px]"
                aria-label={s.title}
                aria-pressed={i === step}
                onClick={() => {
                  play(false)
                  go(i)
                }}
              >
                <span className="size-1.75 rounded-md bg-[color-mix(in_srgb,var(--muted)_32%,transparent)] group-aria-pressed:w-5.5 group-aria-pressed:bg-accent" />
              </button>
            ))}
          </div>
          {step === 2 ? (
            <a className={control + 'text-accent'} href="/sign-up">
              Get started <ArrowRight className="tiny:hidden" />
            </a>
          ) : (
            <button className={control} onClick={() => go(step + 1)}>
              Next <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}
const questions = [
  [
    'Will PostDrop post to my accounts?',
    'Only to accounts you connect, and only posts you confirm. YouTube is opening first and is still being tested. Instagram is coming soon.',
  ],
  [
    'Can I use just one platform?',
    'Yes. Select Instagram Reels, YouTube Shorts, or both in the composer. You can save your draft before connecting an account.',
  ],
  [
    'Which videos can I upload?',
    'Choose MP4 or MOV. For Shorts, use a square or vertical video up to three minutes. PostDrop checks your export and flags issues separately for each destination.',
  ],
  [
    'Can I change a scheduled post?',
    'Yes, while it’s still waiting. Open the draft, make your edits and choose Update schedule. Once publishing starts, cancellation is unavailable.',
  ],
  [
    'What happens if one post fails?',
    'Review the failed destination in History and retry just that post. If the outcome is unclear, check the platform before trying again.',
  ],
]
const tab =
  'rounded-full px-[1.2em] py-[0.66em] font-[440] tracking-[-0.035em] hover:bg-soft max-[1101px]:px-[0.9em] min-[761px]:max-[941px]:px-[0.8em]'
const way =
  'rounded-full bg-soft px-[1.34em] py-[0.7em] text-[length:inherit] font-[555] tracking-[-0.03em] max-[1101px]:px-[1em] compact:py-[0.66em] '
// Beside or under its number, where a line leads on to the next one.
const stepButton =
  'group relative grid grid-cols-[var(--number)_1fr_auto] items-start gap-[clamp(14px,1.45vw,22px)] rounded-[10px] text-left not-last:before:absolute not-last:before:top-[calc(var(--number)+10px)] not-last:before:bottom-[calc(10px-var(--space))] not-last:before:left-[calc(var(--number)/2)] not-last:before:border-l not-last:before:border-line max-[901px]:flex max-[901px]:min-h-11 max-[901px]:items-center max-[901px]:gap-2.25 max-[901px]:px-1.25 max-[901px]:text-[clamp(13px,3.35vw,16px)] max-[901px]:tracking-[-0.03em] max-[901px]:not-last:before:hidden max-sm:w-[33.333%] max-sm:flex-col max-sm:not-last:before:top-[calc(var(--number)/2)] max-sm:not-last:before:left-[calc(50%+24px)] max-sm:not-last:before:block max-sm:not-last:before:w-[calc(100%-48px)] max-sm:not-last:before:border-t max-sm:not-last:before:border-l-0'
const picture =
  'flex min-h-65 flex-col items-center justify-center gap-2.5 rounded-[28px] bg-main p-[6%] inset-ring inset-ring-line'
const file = tile + 'w-[min(100%,280px)]'
const outcome =
  'ml-auto flex items-center gap-1.5 text-[0.85rem] font-bold '
const benefit = 'mt-6 mb-2.5 text-[1.35rem]'
function Landing({ signedIn }: { signedIn: boolean }) {
  const [tour, show] = useState<number | null>(null)
  const [step, setStep] = useState(0)
  const [clip, select] = useState(1)
  const [menu, toggle] = useState(false)
  const top = useRef<HTMLElement>(null)
  // Escape or a press outside the header closes the menu that phones have.
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => {
      if (!top.current!.contains(e.target as Node)) toggle(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      toggle(false)
      top.current!.querySelector<HTMLElement>('.menu')!.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])
  return (
    <div className="landing">
      {/* Everything up here is sized in --u, a hundredth of the width of the scene, so
          that it keeps its shape. A low window gets a smaller scene, rather than one
          whose lower half is out of view. */}
      <div className="cover relative isolate flex min-h-[min(100svh,68vw)] flex-col overflow-hidden [--u:max(7.5px,min(1vw,1.58svh,2.18svh-4.9px))] stacked:[--u:1vw] sideways:stacked:[--u:min(1vw,1.4svh)]">
        <header ref={top} className="top relative z-2 mx-auto flex w-[88%] items-center justify-center gap-[1.5em] py-[max(16px,1.85*var(--u))] text-[length:max(14px,1.04*var(--u))] max-[1101px]:gap-4 max-[1081px]:w-[91%] min-[761px]:max-[941px]:gap-[0.7em] min-[761px]:max-[941px]:text-[13px] compact:justify-between compact:gap-1 compact:py-5 compact:text-[15px] sideways:py-2.5">
          <Brand className="min-h-10 text-[1.35em] tiny:text-[1.16em]" />
          {/* Closes the menu after one of its links, which the keyboard clicks too. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
          <nav
            id="site-nav"
            className={
              'flex items-center rounded-full bg-soft p-1 tracking-[-0.03em] text-muted backdrop-blur-[14px] ' +
              (menu
                ? 'compact:absolute compact:top-[90%] compact:right-0 compact:grid compact:w-[min(230px,92%)] compact:rounded-[20px] compact:bg-surface compact:p-2.5 compact:shadow-float'
                : 'compact:hidden')
            }
            onClick={() => toggle(false)}
          >
            <button className={tab} onClick={() => show(clip)}>
              Product tour
            </button>
            <a className={tab} href="#how">
              How it works
            </a>
            <a className={tab} href="#features">
              Features
            </a>
            <a className={tab} href="#faq">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-[0.72em] compact:gap-0.75 md:[&_.theme-button]:size-[max(42px,2.8em)] md:[&_.theme-button_svg]:size-[max(20px,1.33em)]">
            {signedIn ? (
              <a className={way + 'compact:hidden'} href="/">
                Open studio
              </a>
            ) : (
              <>
                <a className={way} href="/sign-in">
                  Sign in
                </a>
                <a className={way + 'compact:hidden'} href="/sign-up">
                  Join PostDrop
                </a>
              </>
            )}
            <ThemeButton />
            <button
              className="menu hidden text-ink hover:text-accent compact:inline-flex"
              aria-label="Menu"
              aria-expanded={menu}
              aria-controls="site-nav"
              onClick={() => toggle(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </header>
        <section className="hero flex flex-1 flex-col items-center justify-center text-center tracking-[-0.03em]">
          <div className="pitch mt-[max(16px,1.75*var(--u))] w-[96%] compact:mt-[clamp(18px,4svh,46px)] sideways:mt-2">
            <div className="mb-[1.05em] flex items-center justify-center gap-2.25 text-[length:max(14px,1*var(--u))] text-muted stacked:mb-3 sideways:mb-1">
              <Clapperboard className="size-[1.44em] text-accent" />
              For short-form creators
            </div>
            <Headline />
            <p className="mx-auto mt-[1.18em] w-[min(41vw,23em)] text-[length:max(16px,1.36*var(--u))] leading-[1.46] tracking-[-0.028em] text-pretty text-muted stacked:w-[min(80%,23em)] compact:w-[min(90%,23em)] compact:text-balance sideways:mt-2.5">
              Customize each post, choose when it goes out, and track both from
              one dashboard.
            </p>
            <div className="actions mt-[1.45em] sideways:mt-3.5 justify-center gap-[0.92em] text-[length:max(16px,1.25*var(--u))] stacked:text-[clamp(15px,1.8vw,20px)] tiny:text-[14px]">
              <button
                className="primary min-h-[3.12em] min-w-0 gap-[1.05em] py-[0.33em] pr-[0.4em] pl-[1.3em] text-[length:inherit] font-[530] tracking-[-0.028em] small:gap-[0.62em] small:pl-[1em]"
                onClick={() => location.assign('/sign-up')}
              >
                Get started{' '}
                <span className="grid size-[2.38em] place-items-center rounded-full bg-white text-[#cf4218]">
                  <ArrowRight className="size-[1.22em] stroke-3" />
                </span>
              </button>
              <button
                className="watch min-h-[3.12em] min-w-0 rounded-full bg-soft px-[1.55em] text-[length:inherit] font-[530] tracking-[-0.028em] hover:bg-line hover:text-ink small:px-[1.1em]"
                onClick={() => show(clip)}
              >
                <Play className="mr-2 size-[1em]" />
                Watch demo
              </button>
            </div>
          </div>
          <div
            className="artwork pointer-events-none relative -z-1 mt-[calc(-10*var(--u))] mb-[calc(2.2*var(--u))] aspect-[100/32] w-[min(100%,100*var(--u))] compact:w-full [--camera-width:28%] [--posts-top:calc(12.5*var(--u))] [--posts-width:calc(27*var(--u))] [--print:url(#light-print)] before:absolute before:inset-0 before:z-1 before:[background:url('/slate.svg')_4%_100%/30%_auto_no-repeat] before:[filter:url(#day-print)] after:relative after:-mt-px after:mr-[3.6%] after:ml-auto after:block after:aspect-[1254/156] after:w-(--camera-width) after:[background:url('/tripod.svg')_center/100%_100%_no-repeat] after:[filter:var(--print)] dark:[--print:url(#night-print)] dark:before:[filter:none] stacked:mt-(--u) stacked:[--posts-top:calc(3*var(--u))] stacked:[--posts-width:calc(34*var(--u))] compact:mt-7 compact:mb-px compact:aspect-auto compact:h-[calc(var(--posts-top)+var(--posts-width)*0.8)] compact:[--camera-width:min(66vw,340px)] compact:[--posts-top:calc(var(--camera-width)*0.56)] compact:[--posts-width:min(84vw,430px)] compact:before:hidden compact:after:mx-auto"
            aria-hidden="true"
          >
            <div className="desk absolute bottom-[calc(-2*var(--u))] left-1/2 -z-2 h-[calc(8*var(--u))] w-screen -translate-x-1/2 border-t border-accent [background:radial-gradient(circle,var(--accent)_21%,transparent_27%)_0_0/5px_5px,radial-gradient(circle,var(--accent)_21%,transparent_27%)_2.5px_2.5px/5px_5px] [mask-image:linear-gradient(black,transparent_96%)] opacity-52 compact:-bottom-8 compact:h-20" />
            <Film />
            <Posts clip={clips[2]} />
            <img
              className="camera relative mr-[3.6%] ml-auto block h-auto w-(--camera-width) max-w-none [filter:var(--print)] compact:mx-auto"
              alt=""
              width="1254"
              height="1254"
              fetchPriority="high"
              // index.html asks for the same files early.
              sizes="(max-width: 760px) min(66vw, 340px), 28vw"
              srcSet="/camera-480.webp 480w, /camera-800.webp 800w, /camera.webp 1254w"
              src="/camera.webp"
            />
          </div>
        </section>
      </div>
      <section
        className={section + 'overflow-clip border-y border-line bg-main max-sm:py-13.5'}
        id="how"
      >
        <div
          className={
            wrap +
            'grid grid-cols-[45%_51%] items-center justify-between max-[901px]:max-w-137.5 max-[901px]:grid-cols-[1fr] max-[901px]:gap-6 max-[901px]:text-center'
          }
        >
          <div>
            <h2 className="mb-[clamp(34px,3.5vw,54px)] text-[clamp(34px,3.55vw,48px)] font-[620] tracking-[-0.052em] max-[901px]:mb-6.5 max-[901px]:text-[clamp(26px,6.95vw,41px)]">
              How scheduling works
            </h2>
            <div
              className="step-list grid gap-(--space) [--number:36px] [--space:clamp(26px,2.8vw,40px)] max-[901px]:flex max-[901px]:items-center max-[901px]:justify-between max-[901px]:gap-0 max-[901px]:[--number:26px]"
              role="group"
              aria-label="Scheduling steps"
            >
              {steps.map(({ title, label, summary }, i) => (
                <button
                  key={label}
                  className={stepButton}
                  onClick={() => setStep(i)}
                  aria-pressed={step === i}
                >
                  <span className="grid size-(--number) place-items-center rounded-full bg-surface text-base text-headline shadow-[0_0_0_1px_var(--line)] transition-[background-color,box-shadow] group-hover:shadow-[0_0_0_1px_var(--action)] group-aria-pressed:bg-accent group-aria-pressed:text-paper group-aria-pressed:shadow-[0_0_0_5px_var(--tint)] max-[901px]:text-[0.9em]">
                    {i + 1}
                  </span>
                  <span className="max-[901px]:hidden">
                    <b className="text-[clamp(19px,1.65vw,24px)] leading-(--number) font-[620] tracking-[-0.04em] text-ink">
                      {title}
                    </b>
                    <span className="mt-1.25 block max-w-[37ch] text-[clamp(15px,1.2vw,17px)] leading-normal font-[420] tracking-[-0.015em] text-pretty text-muted">
                      {summary}
                    </span>
                  </span>
                  <span className="hidden max-[901px]:block">{label}</span>
                  <ChevronRight className="h-(--number) w-5.5 text-accent opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-aria-pressed:opacity-100 max-[901px]:hidden" />
                </button>
              ))}
            </div>
            <div
              className="mx-auto mt-3.75 hidden max-w-[38ch] items-center text-[clamp(15px,3.6vw,17px)] tracking-[-0.015em] text-balance max-[901px]:grid"
              aria-live="polite"
            >
              {steps.map(({ label, summary }, i) => (
                <p
                  key={label}
                  className="[grid-area:1/1] aria-hidden:invisible"
                  aria-hidden={i !== step}
                >
                  {summary}
                </p>
              ))}
            </div>
          </div>
          <ClipPreview
            step={step}
            clip={clip}
            select={select}
            openTour={() => show(clip)}
          />
        </div>
      </section>
      <section id="features" className={wrap + section}>
        <h2 className={title + 'mb-13 text-center max-[901px]:mb-8'}>
          Control each{' '}
          <span aria-hidden="true" className="whitespace-nowrap">
            <PlatformIcon
              name="instagram"
              className="ml-[0.06em] size-[0.92em] -rotate-6 align-[-0.13em]"
            />
            <PlatformIcon
              name="youtube"
              className="ml-[0.1em] size-[0.92em] rotate-6 align-[-0.13em]"
            />
          </span>{' '}
          destination
        </h2>
        <div className="grid grid-cols-3 gap-6.5 max-[901px]:m-auto max-[901px]:max-w-147.5 max-[901px]:grid-cols-[1fr] max-[901px]:gap-11">
          <article>
            <div className={picture}>
              <div className={file}>
                <div className="still h-11.5 w-7.5 rounded-md photo0" />
                <div>
                  <b className={tileName}>amalfi.mp4</b>
                  <small className={tileNote}>Original video</small>
                </div>
                <PlatformIcon name="youtube" className="ml-auto" />
              </div>
              <div className={file}>
                <div className="still h-11.5 w-7.5 rounded-md photo0" />
                <div>
                  <b className={tileName}>amalfi-small.mp4</b>
                  <small className={tileNote}>Alternate export</small>
                </div>
                <PlatformIcon name="instagram" className="ml-auto" />
              </div>
            </div>
            <h3 className={benefit}>Use a different export</h3>
            <p className="leading-[1.65]">
              Attach a smaller file just for Instagram and keep the original for
              YouTube.
            </p>
          </article>
          <article>
            <div className={picture}>
              <TimeCard ig time="10:00 AM" />
              <TimeCard time="7:30 PM" />
            </div>
            <h3 className={benefit}>Change your plans</h3>
            <p className="leading-[1.65]">
              See your local time zone, move a waiting post, or cancel it before
              publishing starts.
            </p>
          </article>
          <article>
            <div className={picture}>
              <div className={file}>
                <PlatformIcon name="instagram" />
                <b className={tileName}>Reel</b>
                <span className={outcome + 'text-success'}>
                  <Check /> Published
                </span>
              </div>
              <div className={file}>
                <PlatformIcon name="youtube" />
                <b className={tileName}>Short</b>
                <span className={outcome + 'text-danger'}>
                  <RefreshCw /> Retry
                </span>
              </div>
            </div>
            <h3 className={benefit}>Retry only what failed</h3>
            <p className="leading-[1.65]">
              Check each result and retry a failed post without duplicating the
              one that succeeded.
            </p>
          </article>
        </div>
      </section>
      <section
        className={
          wrap +
          section +
          'grid grid-cols-[41%_53%] justify-between border-t border-line max-[901px]:max-w-147.5 max-[901px]:grid-cols-[1fr] max-[901px]:gap-7.5'
        }
        id="faq"
      >
        <h2 className={title}>Common questions</h2>
        <div>
          {questions.map(([q, a]) => (
            <details
              key={q}
              className="group border-b border-line py-5 first:pt-1"
            >
              <summary className="flex items-center justify-between gap-3.75 text-[1.1rem] font-[650] tracking-[-0.02em]">
                {q}
                <Plus className="group-open:rotate-45" />
              </summary>
              <p className="mt-3 leading-[1.65]">{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className={wrap + grown + 'bar border-t border-line py-10'}>
        <Brand className="min-h-10" />
        <nav className="actions flex-wrap">
          <a href="/changelog">Changelog</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
        <a href="/sign-up" className="primary small:w-full">
          Get started <ArrowRight />
        </a>
      </footer>
      {tour !== null && <Tour clip={tour} close={() => show(null)} />}
    </div>
  )
}
export function mountLanding(el: HTMLElement, signedIn = false) {
  const root = createRoot(el)
  root.render(<Landing signedIn={signedIn} />)
  if (['#how', '#features', '#faq'].includes(location.hash))
    requestAnimationFrame(() =>
      document.querySelector(location.hash)?.scrollIntoView(),
    )
  return root
}
