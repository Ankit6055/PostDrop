import { Film } from './film'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  CalendarClock,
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
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Brand, PlatformIcon } from './brand'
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
      <CircleCheck fill="var(--success)" stroke="white" size={20} />
    </div>
  )
}
const steps = [
  {
    icon: CloudUpload,
    title: 'Upload your video once',
    text: 'Choose an MP4 or MOV and preview it in your browser. Save a draft and come back when you’re ready.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Make each post its own',
    text: 'Write a Reel caption. Give your Short a title and description, then choose its visibility and audience.',
  },
  {
    icon: CalendarClock,
    title: 'Choose two start times',
    text: 'Publish now or set a different time for each platform. Follow both posts from your dashboard.',
  },
]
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
function Landing() {
  const [tour, show] = useState<number | null>(null)
  const [step, setStep] = useState(0)
  const [clip, select] = useState(1)
  const [menu, toggle] = useState(false)
  return (
    <div className="landing">
      <div className="cover">
        <header className="wrap top">
          <Brand />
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
            <a className="login" href="/sign-in">
              Sign in
            </a>
            <a className="join" href="/sign-up">
              Join PostDrop
            </a>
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
        <div className="wrap">
          <h2>How scheduling works</h2>
          <div className="walk-grid">
            <div className="step-list">
              {steps.map(({ icon: Icon, title, text }, i) => (
                <button
                  key={i}
                  onClick={() => setStep(i)}
                  aria-pressed={step === i}
                >
                  <Icon />
                  <span>
                    <b>{title}</b>
                    {text}
                  </span>
                </button>
              ))}
            </div>
            <div className="stage">
              <Example index={step} clip={clip} />
              <div className="samples">
                {clips.map((c, i) => (
                  <button
                    key={i}
                    onClick={() => select(i)}
                    aria-pressed={i === clip}
                  >
                    {c.place}
                  </button>
                ))}
              </div>
            </div>
          </div>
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
        <a href="/sign-up" className="primary">
          Get started <ArrowRight />
        </a>
      </footer>
      {tour !== null && <Tour clip={tour} close={() => show(null)} />}
    </div>
  )
}
export function mountLanding(el: HTMLElement) {
  createRoot(el).render(<Landing />)
  if (['#how', '#features', '#faq'].includes(location.hash))
    requestAnimationFrame(() =>
      document.querySelector(location.hash)?.scrollIntoView(),
    )
}
