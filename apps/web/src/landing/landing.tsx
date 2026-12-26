import { ThemeButton } from '../shared/theme'
import { Film } from './film'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ChevronRight,
  Check,
  Clapperboard,
  CircleCheck,
  CloudUpload,
  Clock3,
  Menu,
  Pause,
  Play,
  Plus,
  RefreshCw,
  FileVideo,
  X,
} from 'lucide-react'
import { Brand, PlatformIcon } from '../shared/brand'
import './landing.css'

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
function TimeCard({ ig = false, time }: { ig?: boolean; time: string }) {
  return (
    <div className={'timecard ' + (ig ? 'ig' : 'yt')}>
      <PlatformIcon name={ig ? 'instagram' : 'youtube'} />
      <div>
        <b>{ig ? 'Instagram Reels' : 'YouTube Shorts'}</b>
        <small>
          <Clock3 size={13} />
          Today, {time}
        </small>
      </div>
      <CircleCheck fill="var(--success)" stroke="var(--surface)" size={20} />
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
    <div className="clip-preview">
      <div className="clip-fan" role="group" aria-label="Choose a sample video">
        {clips.map((sample, i) => {
          const offset = (i - clip + clips.length) % clips.length
          const action =
            i === clip ? 'Watch demo with ' + sample.place : sample.place
          return (
            <button
              key={sample.place}
              className={'still photo' + i}
              data-position={['front', 'right', 'left'][offset]}
              aria-label={action}
              title={action}
              onClick={i === clip ? openTour : () => select(i)}
            >
              <span aria-hidden="true">
                <Play fill="currentColor" />
                {sample.length}
              </span>
            </button>
          )
        })}
      </div>
      <div className="clip-detail" aria-live="polite" aria-atomic="true">
        <div key={step + '-' + clip}>
          {step === 0 ? (
            <>
              <div className="clip-name">
                <FileVideo />
                <b>{current.place.toLowerCase().replaceAll(' ', '-')}.mp4</b>
                <CircleCheck fill="var(--success)" stroke="var(--surface)" />
              </div>
              <div className="clip-track" />
              <div className="clip-ready">
                <PlatformIcon name="instagram" />
                <PlatformIcon name="youtube" />
                Ready for both platforms
              </div>
            </>
          ) : (
            <div className="clip-destinations">
              {destinations.map(({ name, field, text, platform, time }) => (
                <div key={name}>
                  <PlatformIcon name={name} />
                  <div>
                    <small>{step === 1 ? field : platform}</small>
                    <b>{step === 1 ? text : 'Today, ' + time}</b>
                  </div>
                  {step === 2 && <Clock3 />}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
function Example({ index, clip = 1 }: { index: number; clip?: number }) {
  const c = clips[clip]
  return (
    <div className="example" key={index}>
      <div className={'still photo' + clip} />
      <div className="example-body">
        {index === 0 ? (
          <>
            <CloudUpload size={32} />
            <b>{c.place.toLowerCase().replaceAll(' ', '-')}.mp4</b>
            <span className="meter" />
            <small>
              <Check /> Ready for both platforms
            </small>
          </>
        ) : index === 1 ? (
          <>
            <span>
              <PlatformIcon name="instagram" /> Reel caption
            </span>
            <b>{c.caption}</b>
            <span>
              <PlatformIcon name="youtube" /> Short title
            </span>
            <b>{c.title}</b>
          </>
        ) : (
          <>
            <TimeCard ig time={c.ig} />
            <TimeCard time={c.yt} />
          </>
        )}
      </div>
    </div>
  )
}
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
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close()
      }}
    >
      <div className="tour">
        <div className="bar">
          <b>PostDrop tour</b>
          <button aria-label="Close tour" onClick={() => ref.current?.close()}>
            <X />
          </button>
        </div>
        <Example index={step} clip={clip} />
        <h2>{steps[step].title}</h2>
        <p>{steps[step].text}</p>
        <div className="bar">
          <button
            onClick={() => {
              if (!playing && step === 2) go(0)
              play(!playing)
            }}
          >
            {playing ? <Pause /> : <Play />}
            {playing ? 'Pause' : step === 2 ? 'Replay' : 'Play'}
          </button>
          <div className="carousel">
            {steps.map((s, i) => (
              <button
                key={i}
                aria-label={s.title}
                aria-pressed={i === step}
                onClick={() => {
                  play(false)
                  go(i)
                }}
              >
                <span />
              </button>
            ))}
          </div>
          {step === 2 ? (
            <a href="/sign-up">
              Get started <ArrowRight />
            </a>
          ) : (
            <button onClick={() => go(step + 1)}>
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
    'Will the demo post to my accounts?',
    'No. The demo uses sample accounts and simulated publishing. You can practice scheduling and retries without posting to a real audience.',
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
function Landing({ signedIn }: { signedIn: boolean }) {
  const [tour, show] = useState<number | null>(null)
  const [step, setStep] = useState(0)
  const [clip, select] = useState(1)
  const [menu, toggle] = useState(false)
  return (
    <div className="landing">
      <div className="cover">
        <header className="wrap top">
          <Brand />
          {/* Closes the menu after one of its links, which the keyboard clicks too. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
          <nav
            id="site-nav"
            className={menu ? 'shown' : ''}
            onClick={() => toggle(false)}
          >
            <button onClick={() => show(clip)}>Product tour</button>
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="actions">
            {signedIn ? (
              <a className="join" href="/">
                Open studio
              </a>
            ) : (
              <>
                <a className="login" href="/sign-in">
                  Sign in
                </a>
                <a className="join" href="/sign-up">
                  Join PostDrop
                </a>
              </>
            )}
            <ThemeButton />
            <button
              className="menu"
              aria-label="Menu"
              aria-expanded={menu}
              aria-controls="site-nav"
              onClick={() => toggle(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </header>
        <section className="hero">
          <div className="pitch">
            <div className="eyeline">
              <Clapperboard />
              For short-form creators
            </div>
            <h1>
              One upload for Instagram
              <br /> Reels and YouTube Shorts.
            </h1>
            <p>
              Customize each post, choose when it goes out, and track both from
              one dashboard.
            </p>
            <div className="actions">
              <button
                className="primary"
                onClick={() => location.assign('/sign-up')}
              >
                Get started{' '}
                <span>
                  <ArrowRight />
                </span>
              </button>
              <button className="watch" onClick={() => show(clip)}>
                Watch demo
              </button>
            </div>
          </div>
          <div className="artwork" aria-hidden="true">
            <div className="desk" />
            <Film />
            <img
              className="camera"
              alt=""
              width="1254"
              height="1254"
              fetchPriority="high"
              src="/camera.webp"
            />
          </div>
        </section>
      </div>
      <section className="walk" id="how">
        <div className="wrap walk-grid">
          <div className="walk-copy">
            <h2>How scheduling works</h2>
            <div
              className="step-list"
              role="group"
              aria-label="Scheduling steps"
            >
              {steps.map(({ title, label, summary }, i) => (
                <button
                  key={label}
                  onClick={() => setStep(i)}
                  aria-pressed={step === i}
                >
                  <span className="step-number">{i + 1}</span>
                  <span className="step-copy">
                    <b>{title}</b>
                    <span>{summary}</span>
                  </span>
                  <span className="step-label">{label}</span>
                  <ChevronRight />
                </button>
              ))}
            </div>
            <div className="step-summary" aria-live="polite">
              {steps.map(({ label, summary }, i) => (
                <p key={label} aria-hidden={i !== step}>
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
      <section id="features" className="wrap benefits">
        <h2>Control each destination</h2>
        <div className="benefits-grid">
          <article>
            <div className="visual">
              <div className="file">
                <div className="still photo0" />
                <div>
                  <b>amalfi.mp4</b>
                  <small>Original video</small>
                </div>
                <PlatformIcon name="youtube" />
              </div>
              <div className="file">
                <div className="still photo0" />
                <div>
                  <b>amalfi-small.mp4</b>
                  <small>Alternate export</small>
                </div>
                <PlatformIcon name="instagram" />
              </div>
            </div>
            <h3>Use a different export</h3>
            <p>
              Attach a smaller file just for Instagram and keep the original for
              YouTube.
            </p>
          </article>
          <article>
            <div className="visual">
              <TimeCard ig time="10:00 AM" />
              <TimeCard time="7:30 PM" />
            </div>
            <h3>Change your plans</h3>
            <p>
              See your local time zone, move a waiting post, or cancel it before
              publishing starts.
            </p>
          </article>
          <article>
            <div className="visual">
              <div className="file">
                <PlatformIcon name="instagram" />
                <b>Reel</b>
                <span className="success">
                  <Check /> Published
                </span>
              </div>
              <div className="file">
                <PlatformIcon name="youtube" />
                <b>Short</b>
                <span className="warning">
                  <RefreshCw /> Retry
                </span>
              </div>
            </div>
            <h3>Retry only what failed</h3>
            <p>
              Check each result and retry a failed post without duplicating the
              one that succeeded.
            </p>
          </article>
        </div>
      </section>
      <section className="wrap faq" id="faq">
        <h2>Common questions</h2>
        <div>
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="wrap bar">
        <Brand />
        <nav className="actions">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
        <a href="/sign-up" className="primary">
          Get started <ArrowRight />
        </a>
      </footer>
      {tour !== null && <Tour clip={tour} close={() => show(null)} />}
    </div>
  )
}
export function mountLanding(el: HTMLElement, signedIn = false) {
  createRoot(el).render(<Landing signedIn={signedIn} />)
  if (['#how', '#features', '#faq'].includes(location.hash))
    requestAnimationFrame(() =>
      document.querySelector(location.hash)?.scrollIntoView(),
    )
}
