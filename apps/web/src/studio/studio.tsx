import { SaveDraft, Scheduled, Clapperboard, CloudUpload, Drafts, Plus, X } from '../shared/icons'
import '@fontsource-variable/inter'
import './ui-sdk.css'
import { Posts } from './dashboard'
import { AccountPage, type SignOut, type User } from './account'
import { go, Planning, Sidebar, toTop, useView, views } from './sidebar'
import { Profile } from './profile'
import { brief } from '../shared/brief'
import { openDialog } from '../shared/dialog'
import { FileName } from '../shared/file-name'
import { Empty, Head, page, toHeading, useTouch, when } from '../shared/page'
import { DraftRow } from '../compose/drafts'
import {
  accountOf,
  isActive,
  Publishing,
  startsSoon,
  useOlder,
  type Job,
} from '../publishing/delivery'
import {
  ending,
  follow,
  lively,
  Progress,
  settled,
  type Target,
  type Watched,
} from '../publishing/progress'
import {
  Connections,
  type Account,
  type Accounts,
  type Platform,
} from '../accounts/accounts'
import { ChannelCard } from '../compose/channel'
import { About } from '../compose/about'
import { CoverButton, CoverPicker, coverOf, coverText } from '../compose/cover'
import { Phone, targetFor, targetsFor, type Look } from '../compose/phone'
import { Choice } from '../shared/choice'
import { PlatformIcon } from '../shared/brand'
import {
  allOwn,
  currentFrames,
  empty,
  platformName,
  platforms,
  settle,
  type Cover,
  type Draft,
  type Post,
} from '../compose/draft'
import { learn, withUsual } from '../compose/usual'
import { createRoot } from 'react-dom/client'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  aim,
  amend,
  askFor,
  beyond,
  covers,
  has,
  offer,
  showsDraft,
  showsJob,
  showing,
  type Scope,
} from './scope'
import { Elsewhere, Switcher, useScope } from './switcher'
import { Late, lateView } from './late'
import { attention, stopped, troubled } from './attention'
import {
  api,
  endSession,
  isLost,
  patiently,
  upload,
  type Step,
} from '../shared/api'
import {
  AccountsLoading,
  draftGrid,
  DraftsLoading,
  HistoryLoading,
  PostsLoading,
} from '../shared/skeleton'
import { Notice } from '../analytics/parts'
import { OverviewLoading } from '../analytics/skeleton'
import { ProgressBar } from '../shared/progress-bar'
import { refuseFile } from '../shared/video-file'
import {
  ask as askToClose,
  forget,
  recall,
  remember,
  store,
} from '../shared/keep'
import { keepLast, lastKept, openLast, rememberPhoto } from '../shared/last'
import { onlyStatsOf, recallStats } from '../analytics/stats'
import { whenIdle } from '../shared/idle'
import { useAwake } from '../shared/awake'

// The files of these are there before they're first opened.
const Chat = lateView('Chat', () =>
  import('../assistant/assistant').then((m) => m.Assistant),
)
const Calendar = lateView('Calendar', () =>
  import('../calendar/calendar').then((m) => m.Calendar),
)
const Analytics = lateView('Analytics', () =>
  import('../analytics/analytics').then((m) => m.Analytics),
)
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

export function describe({ phase, percent, left, waiting }: Step) {
  if (phase === 'reading') return 'Reading your video…'
  if (phase === 'checking') return 'Checking video…'
  if (waiting) return 'Connection lost. Trying again…'
  const minutes = left && Math.round(left / 60)
  const rest =
    minutes === undefined
      ? ''
      : minutes < 1
        ? ' · less than a minute left'
        : minutes < 90
          ? ` · about ${minutes} min left`
          : ` · about ${Math.round(minutes / 60)} hours left`
  return `Uploading ${percent}%${rest}`
}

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
  const [photo, showPhoto] = useState(user.image)
  // The one from the last visit may have changed on another device.
  const [known, know] = useState(user.image)
  if (user.image !== known) {
    know(user.image)
    showPhoto(user.image)
  }
  const setPhoto = (image: string | null) => {
    showPhoto(image)
    rememberPhoto(image)
  }
  const view = useView()
  const touch = useTouch()
  // What was here last time, until the answers are in. That there is nothing is
  // only said once they are. What is waiting to be confirmed may not be by now.
  const [before] = useState(() => {
    const accounts = lastKept<Accounts>('accounts')
    return {
      accounts: accounts?.accounts.length ? accounts : undefined,
      jobs: lastKept<Job[]>('jobs') ?? [],
      posts: lastKept<Post[]>('posts') ?? [],
    }
  })
  const [accounts, update] = useState(before.accounts)
  const refresh = async () => {
    const next: Accounts = await api('/accounts')
    update(next)
    keepLast('accounts', JSON.stringify({ ...next, pending: [] }))
    onlyStatsOf(next.accounts.map((a) => a.id))
    return next
  }
  const connected = accounts?.accounts
  const { scope, several, choose } = useScope(user.id, connected)
  // Names the accounts shown, to notice when they change.
  const shown = scope.join()
  const [jobs, setJobs] = useState(before.jobs)
  // Until the first answer, no posts isn't the same as none.
  const [loaded, arrive] = useState(before.jobs.length > 0)
  // Something the page needs didn't load, however often it was asked for.
  const [missed, miss] = useState(false)
  const [firstJobs] = useState(() => JSON.stringify(before.jobs))
  const lastJobsJson = useRef(firstJobs)
  const reload = async () => {
    const next: Job[] = await api('/jobs')
    const sig = JSON.stringify(next)
    if (sig !== lastJobsJson.current) {
      lastJobsJson.current = sig
      setJobs(next)
      keepLast('jobs', sig)
    }
    arrive(true)
    return next
  }
  // Follow posts closely while one is moving, and not at all in a hidden tab.
  const [watched, watch] = useState<Watched>()
  const progressing = watched && follow(watched, jobs)
  const following = !!progressing && !progressing.every(settled)
  const pace = !jobs.some(startsSoon)
    ? 30000
    : watched?.open && progressing && lively(progressing)
      ? 2000
      : 5000
  const checking = useRef(false)
  const outage = useRef('')
  useEffect(() => {
    const check = () => {
      // Someone who went elsewhere while a post goes out looks at the tab's name.
      if ((document.hidden && !following) || checking.current) return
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
    const timer = setInterval(check, pace)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [pace, following])
  // A job that loses its grant also flags the account.
  const blocked = useMemo(
    () => jobs.filter((j) => j.status === 'attention').length,
    [jobs],
  )
  const seenBlocked = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!loaded) return
    if (seenBlocked.current === undefined) {
      seenBlocked.current = blocked
      return
    }
    if (blocked !== seenBlocked.current) {
      seenBlocked.current = blocked
      if (blocked) patiently(refresh).catch((e) => warn(e.message))
    }
  }, [blocked, loaded])
  const [posts, setPosts] = useState(before.posts)
  const [listed, list] = useState(before.posts.length > 0)
  const [restored] = useState(() => recall(user.id))
  const [id, setId] = useState(() => restored?.id ?? crypto.randomUUID())
  const [d, set] = useState(restored?.d ?? empty)
  // The version of the draft being edited, or 0 for a new one.
  const [base, setBase] = useState(restored?.base ?? 0)
  // A new post goes to the accounts shown now. That's only worked out here until
  // it's saved, so a look at another account changes nothing.
  const draft = base ? d : aim(d, scope, connected)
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
    [step, report] = useState<Step>()
  const stopping = useRef<AbortController>(undefined)
  const say = (text: string) => show({ text, error: false })
  const warn = (text: string) => show({ text, error: true })
  useEffect(() => {
    // Problems stay until they're read.
    if (!message.text || message.error) return
    let timeout = 0
    // The time only counts while someone could be reading it.
    const wait = () => {
      clearTimeout(timeout)
      if (!document.hidden) timeout = window.setTimeout(() => say(''), 8000)
    }
    wait()
    document.addEventListener('visibilitychange', wait)
    return () => {
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange', wait)
    }
  }, [message])
  // Tells how a post ended to someone who didn't wait for it.
  const { text: news = '', error: bad = false } =
    progressing && !watched.open && progressing.every(settled)
      ? ending(progressing)
      : {}
  useEffect(() => {
    if (!news) return
    show({ text: news, error: bad })
    watch(undefined)
  }, [news, bad])
  const load = async () => {
    const next: Post[] = await api('/posts')
    setPosts(next)
    list(true)
    keepLast('posts', JSON.stringify(next))
    return next
  }
  // A draft that was published everywhere leaves the list.
  const published = useMemo(
    () =>
      jobs
        .filter((j) => j.status === 'published')
        .map((j) => j.id)
        .join(),
    [jobs],
  )
  const seenPublished = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!loaded) return
    if (seenPublished.current === undefined) {
      seenPublished.current = published
      return
    }
    if (published !== seenPublished.current) {
      seenPublished.current = published
      if (published) patiently(load).catch((e) => warn(e.message))
    }
  }, [published, loaded])
  // An app on a phone stays open for days. Drafts and accounts may have changed on
  // another device meanwhile.
  useEffect(() => {
    let left = Date.now()
    const back = () => {
      if (document.hidden) left = Date.now()
      // A problem is told by the posts, which are asked about more often.
      else if (Date.now() - left > 60000)
        for (const ask of [load, refresh]) patiently<unknown>(ask).catch(() => {})
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])
  useEffect(
    () =>
      loaded
        ? whenIdle(() => {
            Chat.fetch()
            Calendar.fetch()
            Analytics.fetch()
          })
        : undefined,
    [loaded],
  )
  const fetchAll = (asks: (() => Promise<unknown>)[]) => {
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
  // Where the last click was, and in which dialog, menu or note, if any.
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
      report(undefined)
      showPreview(undefined)
    }
  }
  function edit(next: Partial<Draft>) {
    set(currentFrames(amend(d, draft, next), [video?.id, extra?.id]))
    say('')
  }
  // What was written while a video uploads must not be lost when it's there.
  const written = useRef(d)
  useEffect(() => {
    written.current = d
  }, [d])
  // A frame only makes sense with the video it came from.
  function swap(video: Video | null, extra: Video | null) {
    const d = written.current
    const next = currentFrames(d, [video?.id, extra?.id])
    setVideo(video)
    setExtra(extra)
    set(next)
    if (JSON.stringify(next) !== JSON.stringify(d))
      say('The frame you chose came from the old video. Choose a new one.')
  }
  async function open(key?: string) {
    const p = key ? await api('/posts/' + key) : null
    const saved: Draft = { ...empty, ...p?.draft }
    // A saved draft only gets accounts that are shown, and a post that was sent
    // stays as it was.
    const next =
      connected && !jobs.some((j) => j.post === key)
        ? withUsual(
            saved,
            user.id,
            key ? connected.filter((a) => has(scope, a)) : connected,
          )
        : saved
    setId(key || crypto.randomUUID())
    set(next)
    // A draft for several accounts begins with one that's shown.
    const goes = platforms.filter((x) => next[x])
    const seen = goes.find((x) => key && covers(scope, x)) ?? goes[0]
    setLook({
      p: seen ?? 'instagram',
      id: next.channels?.find((c) => c.provider === seen && has(scope, c))?.id,
    })
    setVideo(p?.video || null)
    setExtra(p?.extra || null)
    setBase(p?.updated ?? 0)
    keep(content(next, p?.video, p?.extra))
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
  // What's in the composer, as it was last saved.
  const current = posts.find((p) => p.id === id)
  // Asks first when there is anything to clear, even if it's saved.
  function startOver() {
    if (!unsaved && !base) return run(() => open())
    const place = current?.done ? 'History' : 'Drafts'
    put({
      name: unsaved ? 'Discard and start a new post' : 'Start a new post',
      title: 'Start a new post?',
      text: [
        !base
          ? 'Everything on this page will be removed. It isn’t saved as a draft.'
          : unsaved
            ? `This page will be cleared, and your unsaved changes will be lost. The saved version stays in ${place}.`
            : `This page will be cleared. Your post is saved and stays in ${place}.`,
      ],
      stay: 'Keep editing',
      go: 'Start new post',
      safe: !unsaved,
      act: () => run(() => open()),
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
  const sent = useMemo(() => jobs.filter((j) => j.post === id), [jobs, id])
  const keptDraft = useMemo<Draft>(() => JSON.parse(kept)[0], [kept])
  // Also where the saved draft goes, so that what was just unticked stays.
  const goals: Draft[] = base ? [draft, keptDraft] : [draft]
  const offered = connected && offer(scope, connected, goals, sent)
  const offers = platforms.filter(
    (p) => covers(scope, p) || goals.some((x) => x[p]),
  )
  const others = beyond(scope, draft, connected ?? [])
  const jobFor = (a: Account) => sent.find((j) => accountOf(j, [a]))
  const waiting = others.map(jobFor).some((j) => j && isActive(j))
  const unsent = others.map(jobFor).some((j) => !j || j.status === 'canceled')
  const tidy = settle(draft, offered)
  async function save(key = id, from = base) {
    if (!video || (!draft.instagram && !draft.youtube))
      throw Error('Choose a video and at least one destination.')
    conflicted.current = true
    const { updated } = await api(
      `/posts/${key}?base=${from}`,
      { ...tidy, original: video.id, alternate: extra?.id ?? null },
      'PUT',
    )
    conflicted.current = false
    setId(key)
    setBase(updated)
    set(tidy)
    keep(content(tidy, video, extra))
    // One that's out everywhere isn't listed under Drafts.
    const done = (await load()).find((p) => p.id === key)?.done
    say(
      done
        ? 'Saved. This post is already published, so it’s in History, not in Drafts.'
        : 'Draft saved.',
    )
  }
  // Saving alone never changes what was confirmed, so it says what stays behind.
  async function keepDraft() {
    let saved = false
    await run(async () => {
      await save()
      saved = true
    })
    if (!saved) return
    // The page isn't locked meanwhile.
    const latest = await reload().catch(() => [])
    const behind = latest.some(
      (j) =>
        j.post === id &&
        j.status === 'scheduled' &&
        (j.outdated || j.dropped) &&
        showsJob(scope, j, connected),
    )
    if (behind)
      show((m) =>
        m.text === 'Draft saved.'
          ? {
              text: 'Draft saved. What’s scheduled hasn’t changed yet. Update it under Publishing.',
              error: false,
            }
          : m,
      )
  }
  const uploading = !!step
  // The chat stays once it was opened, with its own video and conversation.
  const [chatting, chat] = useState(view === 'chat')
  if (view === 'chat' && !chatting) chat(true)
  const [chatStep, reportChat] = useState<Step>()
  const sharing = uploading || !!chatStep
  const [chatUnsaved, holdChat] = useState(false)
  const sending = !!watched && !watched.sent
  const unsaved = content(d, video, extra) !== kept
  // A new post starts with the usual accounts as soon as they're known, even if
  // writing began before that. Until it's changed, it follows what's connected.
  const begun = useRef(!!restored)
  useLayoutEffect(() => {
    if (!connected) return
    const first = !begun.current
    begun.current = true
    if (base || (unsaved && !first)) return
    const start = withUsual(empty, user.id, connected)
    set((d) => ({ ...d, channels: start.channels }))
    keep(content(start))
  }, [connected, base, unsaved, user.id])
  const [leaving, leave] = useState(false)
  useEffect(() => {
    if (unsaved)
      remember({ user: user.id, id, d, video, extra, kept, base, slot })
    else forget()
  }, [unsaved, user.id, id, d, video, extra, kept, base, slot])
  // Only asked once, since a page that is leaving may already say there's no finger.
  const [onPhone] = useState(touch)
  useEffect(() => {
    if (!onPhone) return
    const away = () => {
      if (document.hidden) store()
    }
    document.addEventListener('visibilitychange', away)
    return () => document.removeEventListener('visibilitychange', away)
  }, [onPhone])
  useAwake(uploading)
  useEffect(() => {
    if (!unsaved && !chatUnsaved && !sharing && !sending) return
    addEventListener('beforeunload', askToClose)
    return () => removeEventListener('beforeunload', askToClose)
  }, [unsaved, chatUnsaved, sharing, sending])
  // Tells how it's going in the name of the tab too.
  const sign = step
    ? step.phase === 'reading'
      ? 'Uploading'
      : step.percent + '%'
    : following
      ? 'Publishing'
      : watched?.open && progressing
        ? ending(progressing).error
          ? 'Needs attention'
          : 'Published'
        : ''
  useEffect(() => {
    document.title = (sign && sign + ' · ') + views[view] + ' • PostDrop'
  }, [view, sign])
  const dialog = useRef<HTMLDialogElement>(null)
  const [question, setQuestion] = useState<Question>()
  function put(q: Question) {
    setQuestion(q)
    openDialog(dialog.current)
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
  // Always asked, since a finger easily lands on it in the menu of a phone.
  function askToLeave() {
    put({
      name: 'Sign out',
      title: sharing
        ? 'Sign out during the upload?'
        : unsaved || chatUnsaved
          ? 'Sign out without saving?'
          : 'Sign out?',
      text: [
        sharing &&
          'The upload will stop. To resume it, sign in and select the same file again.',
        unsaved && 'Your unsaved changes to this post will be lost.',
        chatUnsaved && 'The post you’re planning in Chat will be lost.',
        !sharing &&
          !unsaved &&
          !chatUnsaved &&
          'Your drafts stay here, and what’s scheduled still goes out.',
      ].filter((x) => x !== false),
      stay: 'Stay signed in',
      go: 'Sign out',
      safe: !sharing && !unsaved && !chatUnsaved,
      act: depart,
    })
  }
  const [dragging, drag] = useState(false)
  function selectFile(f: File | undefined, alt = false) {
    if (!f || busy) return
    const refused = refuseFile(f)
    if (refused) return warn(refused)
    void run(async () => {
      const url = URL.createObjectURL(f)
      showPreview({ url, alt })
      if (alt) setLook({ p: 'instagram', id: target.id })
      const { signal } = (stopping.current = new AbortController())
      const v = await upload(f, report, signal).catch((e) => {
        URL.revokeObjectURL(url)
        if (!signal.aborted) throw e
      })
      if (!v)
        return say('Upload canceled. Select the same file to go on with it.')
      say('Video uploaded.')
      setLocal((all) => ({ ...all, [v.id]: url }))
      if (alt) swap(video, v)
      else swap(v, null)
      // The post may have been changed during the upload.
      const now = base
        ? written.current
        : aim(written.current, scope, connected)
      if (v.instagram && now.instagram && offers.includes('instagram'))
        warn(
          alt
            ? 'Video uploaded, but Instagram can’t use this one. See why under Instagram Reel.'
            : 'Video uploaded, but Instagram can’t use it. Add a different video for Instagram under Instagram Reel.',
        )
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
  const targets = targetsFor(draft, offered, offers)
  const target = targetFor(targets, look)
  // Instagram gets its own export when there is one.
  const playing = target.p === 'instagram' ? extra || video : video
  const fresh = preview && (!preview.alt || target.p === 'instagram')
  const source = fresh
    ? preview.url
    : playing
      ? (local[playing.id] ?? '/api/media/' + playing.id)
      : ''
  const footage = (v?: Video | null) =>
    v ? { id: v.id, local: local[v.id] } : undefined
  // The image of what the phone shows. Where the platforms have the same one, a
  // change is for both, also while one is off, so that it has it once it's on.
  const [dressing, dress] = useState(false)
  const image = coverOf(target.p, target.text)
  // A frame of the video that is being replaced isn't one of the new video.
  const cover = fresh && image?.frame ? null : image
  const alike = !target.own && draft.cover?.id === draft.thumbnail?.id
  const opposite = target.p === 'instagram' ? 'youtube' : 'instagram'
  const shares =
    !target.own && draft[opposite] && !allOwn(draft, opposite, offered ?? [])
  function setCover(next: Cover | null, same: boolean) {
    const change = coverText(target.p, next)
    if (!target.own)
      return edit(
        same || (!shares && alike) ? { cover: next, thumbnail: next } : change,
      )
    edit({
      channels: draft.channels.map((c) =>
        c.provider === target.p && c.id === target.id
          ? { ...c, custom: { ...c.custom, ...change } }
          : c,
      ),
    })
  }
  // The preview follows whatever is being edited.
  const editing = (p: Platform) => (next: Partial<Draft>, id?: string) => {
    if (next.channels) learn(user.id, p, draft.channels, next.channels)
    edit(next)
    const other = p === 'instagram' ? 'youtube' : 'instagram'
    setLook({ p: next[p] === false && draft[other] ? other : p, id })
  }
  function picker(alt = false, urgent = false) {
    const current = alt ? extra : video
    return (
      <label
        className={
          'picker in-[.channel]:text-start in-[.channel]:whitespace-normal in-[.prompt]:mt-2.25 ' +
          (urgent || !(current || alt) ? 'primary' : 'secondary')
        }
      >
        <CloudUpload className="in-[.screen]:stroke-[1.9]" />
        {current
          ? 'Replace video'
          : alt
            ? 'Add a video for Instagram'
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
  // The posts of the accounts shown. Which account a post belongs to is only
  // known once the accounts are.
  const older = useOlder(jobs, askFor(scope))
  const sorted = !scope.length || !!connected
  const listing = loaded && sorted && (older.complete || !!older.problem)
  const visible = useMemo(
    () => (sorted ? older.jobs.filter((j) => showsJob(scope, j, connected)) : []),
    [sorted, older.jobs, scope, connected],
  )
  const saved = useMemo(() => posts.filter((p) => !p.done), [posts])
  const drafts = useMemo(
    () => saved.filter((p) => showsDraft(scope, p.draft)),
    [saved, scope],
  )
  const jobsOf = useMemo(() => {
    const all = new Map<string, Job[]>()
    for (const j of jobs) {
      const list = all.get(j.post)
      if (list) list.push(j)
      else all.set(j.post, [j])
    }
    return all
  }, [jobs])
  const removal = (p: Post) => ({
    busy,
    others: beyond(scope, p.draft, connected ?? []).length,
    jobs: jobsOf.get(p.id) ?? [],
    shows: (j: Job) => showsJob(scope, j, connected),
    remove: () =>
      run(async () => {
        await api('/posts/' + p.id, undefined, 'DELETE')
        if (p.id === id) await open()
        await Promise.all([load(), reload()])
        say('Draft deleted.')
      }),
  })
  const dropJob = (j: Job, draftToo: boolean) =>
    void run(async () => {
      try {
        await api(
          '/jobs/' + j.id,
          { action: 'cancel', version: j.version },
          'PATCH',
        )
        if (draftToo) {
          await api('/posts/' + j.post, undefined, 'DELETE').catch((e) => {
            throw Error('It won’t be posted, but its draft is still there. ' + e.message)
          })
          if (j.post === id) await open()
          await load()
        }
      } finally {
        // Must not hide how it went.
        await reload().catch(() => {})
      }
      say(
        draftToo
          ? 'Scheduled post and draft deleted.'
          : 'Scheduled post deleted. Its draft is still there.',
      )
    })
  const { upcoming, unresolved } = useMemo(() => {
    let up = 0
    let un = 0
    for (const j of visible) {
      if (isActive(j)) up++
      if (stopped(j)) un++
    }
    return { upcoming: up, unresolved: un }
  }, [visible])
  const scopedAccounts = useMemo(
    () => connected?.filter((a) => has(scope, a)),
    [connected, scope],
  )
  const switcherAttention = useMemo(
    () => attention(scope, connected ?? [], jobs),
    [scope, connected, jobs],
  )
  const accountAlert =
    !!accounts &&
    (accounts.pending.length > 0 ||
      accounts.accounts.some((a) => troubled(a) && has(scope, a)))
  const progress = (step?: Step) =>
    step && {
      text: step.phase === 'reading' ? '…' : step.percent + '%',
      label:
        step.phase === 'reading'
          ? 'reading your video'
          : step.percent + '% uploaded',
    }
  const badges = {
    chat: progress(chatStep),
    create: progress(step),
    scheduled: upcoming && {
      text: String(upcoming),
      label: upcoming + ' in progress or scheduled',
    },
    drafts: drafts.length && {
      text: String(drafts.length),
      label: drafts.length + ' saved',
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
  function showOnly(next: Scope) {
    choose(next)
    // A draft for other accounts makes way for a new post. It's saved, so
    // nothing is lost, unless there's still something to finish.
    if (base && !busy && !unsaved && !slot && !showsDraft(next, d))
      void run(() => open())
  }
  // Leads to where an account is connected, which has to be shown there.
  function manage(p: Platform, account?: Account) {
    if (account ? !has(scope, account) : !covers(scope, p)) choose([])
    go('connections')
  }
  const showAll = () => showOnly([])
  // An account that was just connected would be missing otherwise.
  function welcome({ accounts: next }: Accounts) {
    const fresh = (a: Account) => !connected?.some((x) => x.id === a.id)
    if (next.some((a) => fresh(a) && !has(scope, a)))
      choose(showing(next.filter((a) => fresh(a) || has(scope, a)), next))
  }
  const these =
    scopedAccounts?.length === 1 ? 'this account' : 'these accounts'
  const hidden = useMemo(
    () =>
      scope.length
        ? {
            these,
            jobs: jobs.filter((j) => !showsJob(scope, j, connected)),
            show: showAll,
          }
        : undefined,
    // showAll only closes over choose/open; recompute when scope, jobs, connected, or label changes.
    // oxlint-disable-next-line react/exhaustive-deps
    [scope, these, jobs, connected],
  )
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
        // The rest of a double click that opened or closed a dialog, a menu or a
        // note isn't meant for whatever is under the pointer now. Clicks on
        // something locked count as well, but aren't seen here, so the place has
        // to match too.
        const { layer, x, y } = last.current
        const now = (e.target as Element).closest('dialog, .switcher, .fleeting')
        // Two taps of a finger can be 20 pixels apart.
        const near = Math.hypot(e.clientX - x, e.clientY - y) < 24
        if (e.detail > 1 && near && now !== layer) {
          e.preventDefault()
          e.stopPropagation()
        } else last.current = { layer: now, x: e.clientX, y: e.clientY }
      }}
    >
      <Sidebar
        view={view}
        badges={badges}
        switcher={
          several && (connected || !missed)
            ? (rail, tag) => (
                <Switcher
                  accounts={connected}
                  scope={scope}
                  choose={showOnly}
                  {...switcherAttention}
                  rail={rail}
                  tag={tag}
                />
              )
            : undefined
        }
      >
        <Profile
          user={user}
          photo={photo}
          setPhoto={setPhoto}
          current={view === 'account'}
          leaving={leaving}
          signOut={askToLeave}
          warn={warn}
        />
      </Sidebar>
      {/* Relative, so that hidden labels far down a list scroll with it instead of
          making the page taller. */}
      <div className="view relative my-2 mr-2 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable] rounded-card border border-line bg-main [--content:1400px] max-md:m-0 max-md:overflow-visible max-md:rounded-none max-md:border-0">
        <Planning view={view} badges={badges} />
        {chatting && (
          <Late underway={sharing || sending}>
            <Chat
              user={user.id}
              active={view === 'chat'}
              accounts={connected}
              scope={scope}
              demo={accounts?.mode === 'demo'}
              paused={!!accounts?.paused}
              jobs={jobs}
              step={chatStep}
              report={reportChat}
              hold={holdChat}
              refresh={async () => {
                const [next] = await Promise.all([reload(), load()])
                return next
              }}
              watch={(post, targets) =>
                watch({ post, targets, sent: true, open: true })
              }
              open={reopen}
              manage={() => go('connections')}
            />
          </Late>
        )}
        <section className={page} hidden={view !== 'create'}>
          <Head
            title={
              current?.done ? 'Edit post' : current ? 'Edit draft' : 'Create'
            }
          >
            <button
              className="quiet max-[361px]:px-1.5"
              disabled={busy}
              onClick={startOver}
            >
              <Plus />
              New post
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={keepDraft}
            >
              <SaveDraft />
              Save draft
            </button>
          </Head>
          {slot && (
            <p className="planned mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-control border border-line bg-surface p-1.5 pl-3.5 text-ink">
              <Scheduled className="text-accent" />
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
          {others.length > 0 && (
            <Elsewhere className="mb-4" show={showAll}>
              This post is also for{' '}
              {others.length === 1 ? (
                <>
                  <bdi>{others[0].label.trim()}</bdi>, which you’re not viewing.
                </>
              ) : (
                others.length + ' accounts you’re not viewing.'
              )}{' '}
              {waiting && 'What’s scheduled there stays as it is. '}
              {unsent &&
                `Nothing ${waiting ? 'else ' : ''}is sent there unless you tick it.`}
            </Elsewhere>
          )}
          <div className="composer grid min-w-0 grid-cols-[minmax(0,1fr)_296px] items-start gap-5 md:max-lg:grid-cols-[minmax(0,1fr)_248px] md:max-lg:gap-4 max-md:grid-cols-1">
            <div className="grid min-w-0 gap-5">
              {/* The text can be written, and the preview used, while a video
                  uploads. What needs the video waits for it. */}
              <fieldset
                className="editor grid min-w-0 gap-4"
                disabled={busy && !uploading}
              >
                {offers.includes('instagram') && (
                  <ChannelCard
                    key={id + 'instagram'}
                    p="instagram"
                    d={draft}
                    edit={editing('instagram')}
                    accounts={offered ?? []}
                    problem={(extra || video)?.instagram}
                    advice={(extra || video)?.advice}
                    footage={footage(extra || video)}
                    busy={busy}
                    lead={!!(extra || video?.instagram)}
                  >
                    {video && (
                      <div className="flex flex-wrap items-center gap-2">
                        {picker(true, !!(extra || video).instagram)}
                        <About label="About the video for Instagram">
                          Only Instagram gets this video. Your main video stays
                          the same.
                        </About>
                        {extra && (
                          <>
                            <button
                              className="quiet"
                              disabled={busy}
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
                )}
                {offers.includes('youtube') && (
                  <ChannelCard
                    key={id + 'youtube'}
                    p="youtube"
                    d={draft}
                    edit={editing('youtube')}
                    accounts={offered ?? []}
                    problem={video?.youtube}
                    footage={footage(video)}
                    busy={busy}
                  />
                )}
              </fieldset>
              {accounts && offered && video && (
                <fieldset className="publishing min-w-0" disabled={busy}>
                  <Publishing
                    key={id}
                    post={id}
                    snapshot={{
                      ...tidy,
                      original: video.id,
                      alternate: extra?.id ?? null,
                    }}
                    accounts={offered}
                    shows={(a) => has(scope, a)}
                    manage={manage}
                    jobs={sent}
                    problems={{
                      instagram: (extra || video).instagram,
                      youtube: video.youtube,
                    }}
                    demo={accounts.mode === 'demo'}
                    paused={accounts.paused}
                    upcoming={accounts.soon}
                    unsaved={unsaved}
                    slot={slot}
                    watch={(t) =>
                      watch({
                        post: id,
                        targets: [
                          {
                            provider: t.provider,
                            external: t.external,
                            label: t.label,
                          },
                        ],
                        sent: true,
                        open: true,
                      })
                    }
                    submit={(
                      fn,
                      { asSaved, unsent, keepTime, targets } = {},
                    ) => {
                      if (targets)
                        watch({ post: id, targets, sent: false, open: true })
                      const fail = (target: Target, problem: string) =>
                        watch(
                          (w) =>
                            w && {
                              ...w,
                              targets: w.targets.map((t) =>
                                t === target ? { ...t, problem } : t,
                              ),
                            },
                        )
                      return run(async () => {
                        let done = ''
                        try {
                          if (!asSaved)
                            await save().catch((e) => {
                              throw isLost(e) && unsent
                                ? Error(
                                    `Can’t reach PostDrop. ${unsent} Check your connection, then try again.`,
                                  )
                                : e
                            })
                          try {
                            done = await fn(fail)
                          } finally {
                            // It's asked about again soon, and must not hide
                            // how sending went.
                            await reload().catch(() => {})
                          }
                        } catch (e) {
                          // Nothing went out, which the message explains.
                          if (targets) watch(undefined)
                          throw e
                        }
                        if (!keepTime) plan(undefined)
                        if (targets) watch((w) => w && { ...w, sent: true })
                        say(targets ? '' : done)
                      })
                    }}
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
                  photo={photo}
                  src={source}
                  cover={draft[target.p] ? cover : null}
                  // Frames come from a stored video, so not while a new one uploads.
                  corner={
                    draft[target.p] &&
                    !fresh &&
                    (playing || cover) && (
                      <CoverButton
                        key={'cover ' + target.value}
                        p={target.p}
                        value={cover}
                        busy={busy}
                        open={() => dress(true)}
                      />
                    )
                  }
                  shown={view === 'create'}
                  broken={() => {
                    // The file may have moved since. The uploaded copy hasn't.
                    if (fresh || !playing || !local[playing.id]) return false
                    setLocal(({ [playing.id]: _, ...rest }) => rest)
                    return true
                  }}
                >
                  <Clapperboard className="mb-1.25 size-7.5" />
                  <h2 className="text-white">
                    {dragging ? 'Drop to upload' : 'Add your video'}
                  </h2>
                  <p className="text-balance text-white opacity-72">
                    {touch ? 'Choose an MP4 or MOV' : 'Drop an MP4 or MOV here'}
                  </p>
                  {picker()}
                </Phone>
                {!draft[target.p] && (
                  <small>
                    This post isn’t going to {platformName[target.p]}.
                  </small>
                )}
                {step ? (
                  <div className="grid w-full justify-items-center gap-1">
                    <ProgressBar
                      label="Upload"
                      part={step.phase === 'sending' ? step.percent : undefined}
                    />
                    <small className="tabular-nums">{describe(step)}</small>
                    {step.phase !== 'checking' && (
                      <button
                        type="button"
                        className="quiet"
                        onClick={() => stopping.current?.abort()}
                      >
                        Cancel upload
                      </button>
                    )}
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
              {/* Out here, since what is dropped above is a video. */}
              {dressing && (
                <CoverPicker
                  p={target.p}
                  value={cover}
                  footage={footage(playing)}
                  same={shares ? alike : undefined}
                  change={setCover}
                  close={() => dress(false)}
                />
              )}
            </aside>
          </div>
        </section>
        {view === 'calendar' && (
          <Late underway={sharing || sending}>
            <Calendar
              jobs={jobs}
              loaded={loaded && sorted}
              posts={posts}
              accounts={connected}
              scope={scope}
              busy={busy}
              working={
                unsaved
                  ? d.title.trim() || video?.name || 'your post'
                  : undefined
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
          </Late>
        )}
        {view === 'scheduled' && (
          <Posts
            key="scheduled"
            pending={until(listing, <PostsLoading />)}
            jobs={visible}
            hidden={hidden}
            problem={older.problem}
            posts={posts}
            accounts={connected}
            busy={busy}
            open={reopen}
            drop={dropJob}
            removal={removal}
          />
        )}
        {view === 'history' && (
          <Posts
            key="history"
            past
            pending={until(listing, <HistoryLoading />)}
            jobs={visible}
            hidden={hidden}
            problem={older.problem}
            posts={posts}
            accounts={connected}
            busy={busy}
            open={reopen}
            removal={removal}
          />
        )}
        {view === 'drafts' && (
          <section className={page}>
            <Head title="Drafts" />
            {until(listed, <DraftsLoading />) ??
              (drafts.length ? (
                <div className={draftGrid}>
                  {drafts.map((p) => (
                    <DraftRow
                      key={p.id}
                      scope={scope}
                      post={p}
                      open={() => reopen(p.id)}
                      {...removal(p)}
                    />
                  ))}
                </div>
              ) : saved.length ? (
                <Empty
                  icon={Drafts}
                  title={`No drafts for ${these}`}
                  action={{ label: 'Show all accounts', run: showAll }}
                >
                  Drafts for your other accounts are hidden.
                </Empty>
              ) : (
                <Empty icon={Drafts} title="No drafts yet">
                  Save a video as a draft to finish it later.
                </Empty>
              ))}
          </section>
        )}
        {view === 'analytics' && (
          <Late underway={sharing || sending}>
            <Analytics
              // Starts over with the accounts it's about.
              key={shown}
              accounts={scopedAccounts}
              scoped={scope.length > 0}
              pending={until(!!accounts, <OverviewLoading />)}
              plan={compose}
            />
          </Late>
        )}
        {view === 'connections' && (
          <section className={page}>
            <Head title="Connected accounts" />
            {until(!!accounts, <AccountsLoading />)}
            {accounts && (
              <Connections
                data={accounts}
                jobs={jobs}
                loaded={loaded}
                scope={scope}
                showAll={showAll}
                refresh={() =>
                  Promise.all([refresh().then(welcome), reload()])
                }
              />
            )}
          </section>
        )}
        {view === 'account' && (
          <section className={page}>
            <Head title="Your account" />
            <AccountPage
              user={user}
              leaving={leaving}
              signOut={askToLeave}
            />
          </section>
        )}
      </div>
      <dialog className="review" tabIndex={-1} ref={dialog} aria-label={question?.name}>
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
      {watched?.open && progressing && (
        <Progress
          items={progressing}
          sent={watched.sent}
          demo={accounts?.mode === 'demo'}
          close={() => {
            watch((w) =>
              w && !follow(w, jobs).every(settled)
                ? { ...w, open: false }
                : undefined,
            )
            // The button that opened it may be gone.
            requestAnimationFrame(() => {
              if (document.activeElement === document.body)
                document
                  .querySelector<HTMLElement>(
                    '.view > section:not([hidden]) h1',
                  )
                  ?.focus({ preventScroll: true })
            })
          }}
        />
      )}
      {/* Always present, since a region added with its text isn't announced. */}
      <div
        className="fixed right-5 bottom-5 z-5 flex max-h-[50svh] max-w-[min(calc(100vw-32px),420px)] items-center gap-3 overflow-y-auto rounded-control bg-control py-2 pr-2 pl-3.5 font-[520] text-ink shadow-float empty:hidden max-md:right-4 max-md:bottom-[calc(var(--bar)+12px)]"
        role="status"
      >
        {message.text && (
          <>
            {message.text}
            <button
              className="size-7 flex-none rounded-md text-muted hover:bg-soft hover:text-ink pointer-coarse:size-9"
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
// Gives a way to show what the server says about the user later on.
export function mountStudio(el: HTMLElement, user: User, signOut: SignOut) {
  document.documentElement.dataset.studio = ''
  openLast(user.id)
  recallStats()
  const root = createRoot(el)
  const show = (user: User) =>
    root.render(<Studio user={user} signOut={signOut} />)
  show(user)
  return show
}
