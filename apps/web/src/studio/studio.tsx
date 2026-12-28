import { CalendarClock, CloudUpload, FileVideo, Plus, X } from 'lucide-react'
import '@fontsource-variable/inter'
import { Posts } from './dashboard'
import { AccountPage, type SignOut, type User } from './account'
import { go, Planning, Sidebar, toTop, useView } from './sidebar'
import { Calendar } from '../calendar/calendar'
import { Analytics } from '../analytics/analytics'
import { Profile } from './profile'
import { brief } from '../shared/brief'
import { FileName } from '../shared/file-name'
import { Empty, Head, page, toHeading, when } from '../shared/page'
import { DraftRow } from '../compose/drafts'
import { isActive, Publishing, startsSoon, type Job } from '../publishing/delivery'
import {
  Connections,
  ending,
  expired,
  type Accounts,
  type Platform,
} from '../accounts/accounts'
import { ChannelCard } from '../compose/channel'
import { CoverCard } from '../compose/cover'
import { Phone, targetFor, targetsFor, type Look } from '../compose/phone'
import { Choice } from '../shared/choice'
import { PlatformIcon } from '../shared/brand'
import {
  currentFrames,
  empty,
  platformName,
  settle,
  type Draft,
  type Post,
} from '../compose/draft'
import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { api, endSession, patiently, upload } from '../shared/api'
import {
  AccountsLoading,
  DraftsLoading,
  PostsLoading,
} from '../shared/skeleton'
import { Notice } from '../analytics/parts'
import { OverviewLoading } from '../analytics/skeleton'
import { ask as askToClose, forget, recall, remember } from '../shared/keep'
export type Video = {
  id: string
  name: string
  width: number
  height: number
  duration: number
  instagram: string
  youtube: string
  advice?: string
}
// Tells whether the composer still matches what was opened or saved.
const content = (d: Draft, video?: Video | null, extra?: Video | null) =>
  JSON.stringify([d, video?.id, extra?.id])

// A choice to make before something is given up.
type Question = {
  name: string
  title: string
  text: string[]
  stay: string
  go: string
  safe?: boolean
  act: () => void
}

function Studio({ user, signOut }: { user: User; signOut: SignOut }) {
  const view = useView()
  const [accounts, update] = useState<Accounts>()
  const refresh = async () => update(await api('/accounts'))
  const [jobs, setJobs] = useState<Job[]>([])
  // Until the first answer, no posts isn't the same as none.
  const [loaded, arrive] = useState(false)
  // Something the page needs didn't load, however often it was asked for.
  const [missed, miss] = useState(false)
  const reload = async () => {
    setJobs(await api('/jobs'))
    arrive(true)
  }
  // Follow posts closely while one is moving, and not at all in a hidden tab.
  const moving = jobs.some(startsSoon)
  const checking = useRef(false)
  const outage = useRef('')
  useEffect(() => {
    const check = () => {
      if (document.hidden || checking.current) return
      checking.current = true
      patiently(reload)
        .then(
          () => {
            const over = outage.current
            outage.current = ''
            // Another message may have taken its place.
            if (over)
              show((m) => (m.text === over ? { text: '', error: false } : m))
          },
          (e) => {
            // Once is enough. The next answer clears it.
            if (!outage.current) warn(e.message)
            miss(true)
            outage.current = e.message
          },
        )
        .finally(() => {
          checking.current = false
        })
    }
    check()
    const timer = setInterval(check, moving ? 5000 : 30000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [moving])
  // A job that loses its grant also flags the account.
  const blocked = jobs.filter((j) => j.status === 'attention').length
  useEffect(() => {
    if (blocked) patiently(refresh).catch((e) => warn(e.message))
  }, [blocked])
  const [posts, setPosts] = useState<Post[]>([])
  const [listed, list] = useState(false)
  const [restored] = useState(() => recall(user.id))
  const [id, setId] = useState(() => restored?.id ?? crypto.randomUUID())
  const [d, set] = useState(restored?.d ?? empty)
  // The version of the draft being edited, or 0 for a new one.
  const [base, setBase] = useState(restored?.base ?? 0)
  // The file being uploaded, played from this device.
  const [preview, showPreview] = useState<{ url: string; alt: boolean }>()
  // Files picked since the page opened keep playing from here once uploaded.
  const [local, setLocal] = useState<Record<string, string>>({})
  const [look, setLook] = useState<Look>({
    p: d.instagram || !d.youtube ? 'instagram' : 'youtube',
  })
  const [video, setVideo] = useState(restored?.video ?? null),
    [extra, setExtra] = useState(restored?.extra ?? null)
  // The time picked in the calendar for the post in the composer.
  const [slot, plan] = useState(restored?.slot)
  const [kept, keep] = useState(() => restored?.kept ?? content(empty))
  const [busy, lock] = useState(false),
    [message, show] = useState({ text: '', error: false }),
    [progress, report] = useState(-1)
  const say = (text: string) => show({ text, error: false })
  const warn = (text: string) => show({ text, error: true })
  useEffect(() => {
    // Problems stay until they're read.
    if (!message.text || message.error) return
    const timeout = setTimeout(() => say(''), 8000)
    return () => clearTimeout(timeout)
  }, [message])
  const load = async () => {
    setPosts(await api('/posts'))
    list(true)
  }
  const fetchAll = (asks: (() => Promise<void>)[]) => {
    miss(false)
    for (const ask of asks)
      patiently(ask).catch((e) => {
        warn(e.message)
        miss(true)
      })
  }
  useEffect(() => {
    fetchAll([refresh, load])
    if (restored) say('Your unsaved changes are back.')
  }, [restored])
  // Where the last click was, and in which dialog, if any.
  const last = useRef({ layer: null as Element | null, x: 0, y: 0 })
  // Locking the composer takes the focus from the button that was pressed.
  const pressed = useRef<Element | null>(null)
  useEffect(() => {
    if (busy) return
    const el = pressed.current
    pressed.current = null
    if (el instanceof HTMLElement && document.activeElement === document.body)
      el.focus({ preventScroll: true })
  }, [busy])
  // Set while a draft is being saved, the only step another tab can block.
  const conflicted = useRef(false)
  async function run(fn: () => Promise<void>) {
    pressed.current = document.activeElement
    lock(true)
    say('')
    try {
      await fn()
    } catch (e) {
      const { message, status } = e as Error & { status?: number }
      if (status === 409 && conflicted.current) settleConflict(message)
      else warn(message)
    } finally {
      conflicted.current = false
      lock(false)
      report(-1)
      showPreview(undefined)
    }
  }
  function edit(next: Partial<Draft>) {
    set(currentFrames({ ...d, ...next }, [video?.id, extra?.id]))
    say('')
  }
  // A frame only makes sense with the video it came from.
  function swap(video: Video | null, extra: Video | null) {
    const next = currentFrames(d, [video?.id, extra?.id])
    setVideo(video)
    setExtra(extra)
    set(next)
    if (JSON.stringify(next) !== JSON.stringify(d))
      say('The frame you chose came from the old video. Choose a new one.')
  }
  async function open(key?: string) {
    const p = key ? await api('/posts/' + key) : null
    const draft = { ...empty, ...p?.draft }
    setId(key || crypto.randomUUID())
    set(draft)
    setLook({ p: draft.instagram || !draft.youtube ? 'instagram' : 'youtube' })
    setVideo(p?.video || null)
    setExtra(p?.extra || null)
    setBase(p?.updated ?? 0)
    keep(content(draft, p?.video, p?.extra))
    // The time was for the post that was here before.
    plan(undefined)
    toTop()
  }
  // Asks first when the composer has changes that aren't saved.
  function replace(fn: () => Promise<void>) {
    if (!unsaved) return run(fn)
    put({
      name: 'Discard changes',
      title: 'Discard your changes?',
      text: ['The post you’re working on has changes that aren’t saved.'],
      stay: 'Keep editing',
      go: 'Discard changes',
      act: () => run(fn),
    })
  }
  function reopen(key: string, time?: number) {
    const show = () => {
      if (time) plan(time)
      go('create')
    }
    // It's already open, along with its unsaved changes.
    if (key === id && unsaved) return show()
    void replace(async () => {
      await open(key)
      show()
    })
  }
  function compose(time?: number) {
    // Keeps what is being worked on, rather than starting over.
    if (busy || unsaved) {
      if (time) plan(time)
      return go('create')
    }
    void run(async () => {
      await open()
      plan(time)
      go('create')
    })
  }
  const settled = settle(d, accounts?.accounts)
  async function save(key = id, from = base) {
    if (!video || (!d.instagram && !d.youtube))
      throw Error('Choose a video and at least one destination.')
    conflicted.current = true
    const { updated } = await api(
      `/posts/${key}?base=${from}`,
      { ...settled, original: video.id, alternate: extra?.id ?? null },
      'PUT',
    )
    conflicted.current = false
    setId(key)
    setBase(updated)
    set(settled)
    keep(content(settled, video, extra))
    await load()
    say('Draft saved.')
  }
  const uploading = progress >= 0
  const unsaved = content(d, video, extra) !== kept
  const [leaving, leave] = useState(false)
  useEffect(() => {
    if (unsaved)
      remember({ user: user.id, id, d, video, extra, kept, base, slot })
    else forget()
  }, [unsaved, user.id, id, d, video, extra, kept, base, slot])
  useEffect(() => {
    if (!unsaved && !uploading) return
    addEventListener('beforeunload', askToClose)
    return () => removeEventListener('beforeunload', askToClose)
  }, [unsaved, uploading])
  const dialog = useRef<HTMLDialogElement>(null)
  const [question, setQuestion] = useState<Question>()
  function put(q: Question) {
    setQuestion(q)
    dialog.current?.showModal()
  }
  const settleConflict = (title: string) =>
    put({
      name: 'Draft conflict',
      title,
      text: [
        'Keep both by saving your version as a new draft. Or close this, then open the draft again to see the other version.',
      ],
      stay: 'Not now',
      go: 'Save as new draft',
      safe: true,
      act: () => run(() => save(crypto.randomUUID(), 0)),
    })
  async function depart() {
    leave(true)
    const failure = await endSession(signOut)
    if (!failure) return
    warn(failure)
    leave(false)
  }
  function askToLeave() {
    if (!uploading && !unsaved) return depart()
    put({
      name: 'Sign out',
      title: uploading
        ? 'Sign out during the upload?'
        : 'Sign out without saving?',
      text: [
        uploading &&
          'The upload will stop. To resume it, sign in and select the same file again.',
        unsaved && 'Your unsaved changes to this post will be lost.',
      ].filter((x) => x !== false),
      stay: 'Stay signed in',
      go: 'Sign out',
      act: depart,
    })
  }
  const [dragging, drag] = useState(false)
  function selectFile(f: File | undefined, alt = false) {
    if (!f || busy) return
    if (
      !['video/mp4', 'video/quicktime'].includes(f.type) &&
      !/\.(mp4|mov)$/i.test(f.name)
    )
      return warn('Choose an MP4 or MOV video.')
    void run(async () => {
      const url = URL.createObjectURL(f)
      showPreview({ url, alt })
      if (alt) setLook({ p: 'instagram', id: target.id })
      report(0)
      const v = await upload(f, report).catch((e) => {
        URL.revokeObjectURL(url)
        throw e
      })
      setLocal((all) => ({ ...all, [v.id]: url }))
      if (alt) swap(video, v)
      else swap(v, null)
    })
  }
  // Where the preview stops while the form scrolls: below the header, or higher
  // when it's taller than the window, so that its end stays in view.
  const side = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = side.current
    const view = el?.closest('.view')
    if (!el || !view) return
    const watch = new ResizeObserver(() => {
      const rest = Math.min(76, view.clientHeight - el.offsetHeight - 16)
      el.style.setProperty('--rest', rest + 'px')
    })
    watch.observe(el)
    watch.observe(view)
    return () => watch.disconnect()
  }, [])
  const targets = targetsFor(d, accounts?.accounts)
  const target = targetFor(targets, look)
  // Instagram gets its own export when there is one.
  const playing = target.p === 'instagram' ? extra || video : video
  const fresh = preview && (!preview.alt || target.p === 'instagram')
  const source = fresh
    ? preview.url
    : playing
      ? (local[playing.id] ?? '/api/media/' + playing.id)
      : ''
  const footage = (v: Video | null) =>
    v ? { id: v.id, local: local[v.id] } : undefined
  // The preview follows whatever is being edited.
  const editing = (p: Platform) => (next: Partial<Draft>, id?: string) => {
    edit(next)
    const other = p === 'instagram' ? 'youtube' : 'instagram'
    setLook({ p: next[p] === false && d[other] ? other : p, id })
  }
  function picker(alt = false) {
    const current = alt ? extra : video
    return (
      <label
        className={
          'picker in-[.channel]:text-start in-[.channel]:whitespace-normal in-[.prompt]:mt-2.25 ' +
          (current || alt ? 'secondary' : 'primary')
        }
      >
        <CloudUpload className="in-[.screen]:stroke-[1.9]" />
        {current
          ? 'Replace video'
          : alt
            ? 'Attach Instagram export'
            : 'Select video'}
        <input
          type="file"
          accept="video/mp4,video/quicktime,.mov"
          disabled={busy}
          onChange={(e) => {
            selectFile(e.target.files?.[0], alt)
            e.target.value = ''
          }}
        />
      </label>
    )
  }
  const upcoming = jobs.filter(isActive).length
  // A deleted draft can't be retried, so it needs no review.
  const unresolved = jobs.filter(
    (j) => !j.gone && ['failed', 'attention'].includes(j.status),
  ).length
  const accountAlert =
    !!accounts &&
    (accounts.pending.length > 0 ||
      accounts.accounts.some((a) => expired(a) || ending(a)))
  const badges = {
    create: uploading && {
      text: progress + '%',
      label: progress + '% uploaded',
    },
    scheduled: upcoming && {
      text: String(upcoming),
      label: upcoming + ' in progress or scheduled',
    },
    drafts: posts.length && {
      text: String(posts.length),
      label: posts.length + ' saved',
    },
    history: unresolved && {
      text: String(unresolved),
      label: unresolved + ' to review',
      alert: true,
    },
    connections: accountAlert && {
      text: '!',
      label: 'needs your attention',
      alert: true,
    },
  }
  const until = (known: boolean, skeleton: ReactNode) =>
    known ? undefined : missed ? (
      <Notice retry={() => fetchAll([refresh, load, reload])}>
        This couldn’t be loaded.
      </Notice>
    ) : (
      skeleton
    )
  return (
    <div
      className="studio flex h-svh bg-paper text-sm leading-[1.45] tracking-[-0.006em] wrap-anywhere max-md:block max-md:h-auto max-md:min-h-svh max-md:bg-main"
      onClickCapture={(e) => {
        // The rest of a double click that opened or closed a dialog isn't meant
        // for whatever is under the pointer now. Clicks on something locked
        // count as well, but aren't seen here, so the place has to match too.
        const { layer, x, y } = last.current
        const now = (e.target as Element).closest('dialog')
        // Two taps of a finger can be 20 pixels apart.
        const near = Math.hypot(e.clientX - x, e.clientY - y) < 24
        if (e.detail > 1 && near && now !== layer) {
          e.preventDefault()
          e.stopPropagation()
        } else last.current = { layer: now, x: e.clientX, y: e.clientY }
      }}
    >
      <Sidebar view={view} badges={badges}>
        <Profile
          user={user}
          current={view === 'account'}
          leaving={leaving}
          signOut={askToLeave}
          warn={warn}
        />
      </Sidebar>
      <div className="view my-2 mr-2 min-w-0 flex-1 overflow-y-auto rounded-card border border-line bg-main [--content:1400px] max-md:m-0 max-md:overflow-visible max-md:rounded-none max-md:border-0">
        <Planning view={view} badges={badges} />
        <section className={page} hidden={view !== 'create'}>
          <Head
            title={posts.some((p) => p.id === id) ? 'Edit draft' : 'Create'}
          >
            <button
              className="quiet"
              disabled={busy}
              onClick={() => replace(() => open())}
            >
              <Plus />
              New draft
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => run(() => save())}
            >
              Save draft
            </button>
          </Head>
          {slot && (
            <p className="planned mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-control border border-line bg-surface p-1.5 pl-3.5 text-ink">
              <CalendarClock className="text-accent" />
              <span className="flex-[1_1_220px]">
                Planned for <b>{when(slot)}</b>.{' '}
                {slot <= Date.now()
                  ? 'That time has passed.'
                  : jobs.some((j) => j.post === id && j.status === 'scheduled')
                    ? 'This post is scheduled already. Choose Change time below to move it.'
                    : 'Choose Schedule below when it’s ready.'}
              </span>
              <button
                type="button"
                className="quiet"
                onClick={(e) => {
                  toHeading(e.currentTarget)
                  plan(undefined)
                }}
              >
                Remove time
              </button>
            </p>
          )}
          <div className="composer grid min-w-0 grid-cols-[minmax(0,1fr)_296px] items-start gap-5 md:max-lg:grid-cols-[minmax(0,1fr)_248px] md:max-lg:gap-4 max-md:grid-cols-1">
            <div className="grid min-w-0 gap-5">
              {/* The preview stays usable while a video uploads. */}
              <fieldset className="editor grid min-w-0 gap-4" disabled={busy}>
                <ChannelCard
                  key={id + 'instagram'}
                  p="instagram"
                  d={d}
                  edit={editing('instagram')}
                  accounts={accounts?.accounts ?? []}
                  problem={(extra || video)?.instagram}
                  advice={(extra || video)?.advice}
                  footage={footage(extra || video)}
                  run={run}
                >
                  {video && (
                    <div className="flex flex-wrap items-center gap-2">
                      {picker(true)}{' '}
                      {extra && (
                        <>
                          <button
                            className="quiet"
                            title={extra.name}
                            onClick={() => swap(video, null)}
                          >
                            Remove {brief(extra.name)}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </ChannelCard>
                <ChannelCard
                  key={id + 'youtube'}
                  p="youtube"
                  d={d}
                  edit={editing('youtube')}
                  accounts={accounts?.accounts ?? []}
                  problem={video?.youtube}
                  footage={footage(video)}
                  run={run}
                />
              </fieldset>
              {accounts && video && (
                <fieldset className="publishing min-w-0" disabled={busy}>
                  <Publishing
                    key={id}
                    post={id}
                    snapshot={{
                      ...settled,
                      original: video.id,
                      alternate: extra?.id ?? null,
                    }}
                    accounts={accounts.accounts}
                    jobs={jobs.filter((j) => j.post === id)}
                    problems={{
                      instagram: (extra || video).instagram,
                      youtube: video.youtube,
                    }}
                    demo={accounts.mode === 'demo'}
                    upcoming={accounts.soon}
                    unsaved={unsaved}
                    slot={slot}
                    submit={(fn, { asSaved, keepTime } = {}) =>
                      run(async () => {
                        if (!asSaved) await save()
                        let done
                        try {
                          done = await fn()
                        } finally {
                          await reload()
                        }
                        if (!keepTime) plan(undefined)
                        say(done)
                      })
                    }
                  />
                </fieldset>
              )}
            </div>
            <aside
              ref={side}
              // In one column, the video still comes first. Beside a long form it
              // stays in view, or as much of its end as fits.
              className="isolate grid min-w-0 gap-4 max-md:-order-1 md:sticky md:top-(--rest)"
            >
              {/* The file button inside does the same without a drag. */}
              <div
                className={
                  (dragging ? 'dragging ' : '') +
                  'grid min-w-0 justify-items-center gap-3 text-center'
                }
                onDragOver={(e) => {
                  e.preventDefault()
                  if (!busy) drag(true)
                }}
                onDragLeave={(e) => {
                  if (
                    !(e.relatedTarget instanceof Node) ||
                    !e.currentTarget.contains(e.relatedTarget)
                  )
                    drag(false)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  drag(false)
                  selectFile(e.dataTransfer.files[0])
                }}
              >
                <Choice
                  label="Preview as"
                  groups={[
                    {
                      options: targets.map((t) => ({
                        ...t,
                        icon: <PlatformIcon name={t.p} />,
                      })),
                    },
                  ]}
                  value={target.value}
                  choose={(value) =>
                    setLook(targets.find((t) => t.value === value)!)
                  }
                />
                <Phone
                  key={source}
                  target={target}
                  src={source}
                  shown={view === 'create'}
                  broken={() => {
                    // The file may have moved since. The uploaded copy hasn't.
                    if (fresh || !playing || !local[playing.id]) return false
                    setLocal(({ [playing.id]: _, ...rest }) => rest)
                    return true
                  }}
                >
                  <FileVideo className="mb-1.25 size-7.5 stroke-[1.6]" />
                  <h2 className="text-white">
                    {dragging ? 'Drop to upload' : 'Add your video'}
                  </h2>
                  <p className="text-balance text-white opacity-72">Drop an MP4 or MOV here</p>
                  {picker()}
                </Phone>
                {!d[target.p] && (
                  <small>
                    This post isn’t going to {platformName[target.p]}.
                  </small>
                )}
                {progress >= 0 ? (
                  <div className="w-full">
                    <progress
                      className="w-full"
                      value={progress} max={100} />
                    <small>
                      {progress === 100
                        ? 'Checking video…'
                        : 'Uploading ' + progress + '%'}
                    </small>
                  </div>
                ) : playing ? (
                  <>
                    <div className="grid max-w-full">
                      <b dir="auto">
                        <FileName key={playing.id}>{playing.name}</FileName>
                      </b>
                      <small>
                        {playing.width} × {playing.height} ·{' '}
                        {playing.duration.toFixed(1)}s
                      </small>
                    </div>
                    {/* Replaces the video on the screen. */}
                    {picker(playing === extra)}
                  </>
                ) : (
                  <small>Select the same file to resume an upload.</small>
                )}
              </div>
              <CoverCard
                key={id + 'cover'}
                d={d}
                edit={(next, p) => (p ? editing(p)(next) : edit(next))}
                accounts={accounts?.accounts ?? []}
                footage={{
                  instagram: footage(extra || video),
                  youtube: footage(video),
                }}
                busy={busy}
                run={run}
              />
            </aside>
          </div>
        </section>
        {view === 'calendar' && (
          <Calendar
            jobs={jobs}
            loaded={loaded}
            posts={posts}
            accounts={accounts?.accounts}
            busy={busy}
            working={
              unsaved ? d.title.trim() || video?.name || 'your post' : undefined
            }
            open={reopen}
            create={compose}
            act={(fn) =>
              run(async () => {
                let done
                try {
                  done = await fn()
                } finally {
                  await reload()
                }
                say(done)
              })
            }
          />
        )}
        {view === 'scheduled' && (
          <Posts
            key="scheduled"
            pending={until(loaded, <PostsLoading />)}
            jobs={jobs}
            posts={posts}
            accounts={accounts?.accounts}
            busy={busy}
            open={reopen}
          />
        )}
        {view === 'history' && (
          <Posts
            key="history"
            past
            pending={until(loaded, <PostsLoading />)}
            jobs={jobs}
            posts={posts}
            accounts={accounts?.accounts}
            busy={busy}
            open={reopen}
          />
        )}
        {view === 'drafts' && (
          <section className={page}>
            <Head title="Drafts" />
            {until(listed, <DraftsLoading />) ??
              (posts.length ? (
                <div className="card list">
                  {posts.map((p) => (
                    <DraftRow
                      key={p.id}
                      post={p}
                      busy={busy}
                      active={jobs.some((j) => j.post === p.id && isActive(j))}
                      open={() => reopen(p.id)}
                      remove={() =>
                        run(async () => {
                          await api('/posts/' + p.id, undefined, 'DELETE')
                          if (p.id === id) await open()
                          await Promise.all([load(), reload()])
                          say('Draft deleted.')
                        })
                      }
                    />
                  ))}
                </div>
              ) : (
                <Empty icon={FileVideo} title="No drafts yet">
                  Save a video as a draft to finish it later.
                </Empty>
              ))}
          </section>
        )}
        {view === 'analytics' && (
          <Analytics
            data={accounts}
            pending={until(!!accounts, <OverviewLoading />)}
            plan={compose}
          />
        )}
        {view === 'connections' && (
          <section className={page}>
            <Head title="Connected accounts" />
            {until(!!accounts, <AccountsLoading />)}
            {accounts && (
              <Connections
                data={accounts}
                jobs={jobs}
                refresh={() => Promise.all([refresh(), reload()])}
              />
            )}
          </section>
        )}
        {view === 'account' && (
          <section className={page}>
            <Head title="Your account" />
            <AccountPage user={user} leaving={leaving} signOut={askToLeave} />
          </section>
        )}
      </div>
      <dialog className="review" ref={dialog} aria-label={question?.name}>
        <h2>{question?.title}</h2>
        {question?.text.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="bar">
          <button
            type="button"
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            {question?.stay}
          </button>
          <button
            type="button"
            // A new button, so it doesn't fade from the last question's color.
            key={question?.name}
            className={question?.safe ? 'primary' : 'primary danger'}
            onClick={() => {
              dialog.current?.close()
              question?.act()
            }}
          >
            {question?.go}
          </button>
        </div>
      </dialog>
      {/* Always present, since a region added with its text isn't announced. */}
      <div
        className="fixed right-5 bottom-5 z-5 flex max-h-[50svh] max-w-[min(calc(100vw-32px),420px)] items-center gap-3 overflow-y-auto rounded-control bg-control py-2 pr-2 pl-3.5 font-[520] text-ink shadow-float empty:hidden max-md:right-4 max-md:bottom-[calc(72px+env(safe-area-inset-bottom))]"
        role="status"
      >
        {message.text && (
          <>
            {message.text}
            <button
              className="size-7 flex-none rounded-md text-muted hover:bg-soft hover:text-ink"
              aria-label="Dismiss message"
              onClick={() => say('')}
            >
              <X />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
export function mountStudio(el: HTMLElement, user: User, signOut: SignOut) {
  createRoot(el).render(<Studio user={user} signOut={signOut} />)
}
