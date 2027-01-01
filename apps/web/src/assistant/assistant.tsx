import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import { useEffect, useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import type { Account } from '../accounts/accounts'
import { channelsFor, empty, platforms } from '../compose/draft'
import { learn, withUsual } from '../compose/usual'
import type { Job } from '../publishing/delivery'
import type { Target } from '../publishing/progress'
import { api, patiently, stream, upload, type Step } from '../shared/api'
import { PlatformIcon } from '../shared/brand'
import { FileName } from '../shared/file-name'
import { ArrowUp, CloudUpload, Plus, X } from '../shared/icons'
import { Head, page } from '../shared/page'
import { ProgressBar } from '../shared/progress-bar'
import { refuseFile } from '../shared/video-file'
import { has, type Scope } from '../studio/scope'
import { describe, type Video } from '../studio/studio'
import { PlanCard } from './card'
import { MemoryDialog, type Memory } from './memory'
import { changesFor, rowsOf, toDraft, wordsOf, type ChatMessage, type Plan } from './plan'

// The AI SDK checks data with zod, whose faster way the page's security policy
// would report.
z.config({ jitless: true })

type Clip = { name: string; url: string; video?: Video }
// One post, from the first plan to what was sent.
type Work = {
  post: string
  // The version of its draft, or 0 until there is one.
  base: number
  plan?: Plan
  // The video it was sent with, which then leaves the message field.
  clip?: Clip
  // The plan as it was last saved.
  saved?: string
  // The message that has the card.
  message?: string
}
const begin = (): Work => ({ post: crypto.randomUUID(), base: 0 })

const ideas = [
  'Post this on Instagram at 10 PM and on YouTube Shorts at 11 PM',
  'Post it everywhere tomorrow at 9 AM. It’s about ',
  'Always label my videos as made with AI, and keep YouTube public and not for kids',
]
const bubble = 'max-w-[85%] rounded-card px-3.5 py-2.25 whitespace-pre-wrap'

export function Assistant({
  user,
  active,
  accounts = [],
  scope,
  demo,
  paused,
  jobs,
  step,
  report,
  refresh,
  watch,
  open,
  manage,
}: {
  user: string
  active: boolean
  accounts?: Account[]
  scope: Scope
  demo: boolean
  paused: boolean
  jobs: Job[]
  // How far the upload is, which the sidebar shows too.
  step?: Step
  report: (step?: Step) => void
  // Reads the posts and drafts again, and resolves to the posts.
  refresh: () => Promise<Job[]>
  watch: (post: string, targets: Target[]) => void
  open: (post: string) => void
  manage: () => void
}) {
  const [memories, setMemories] = useState<Memory[]>([])
  const [ready, setReady] = useState<boolean>()
  const [managing, showMemories] = useState(false)
  const [text, type] = useState('')
  const [clip, attach] = useState<Clip>()
  const [work, setWork] = useState(begin)
  const [busy, lock] = useState(false)
  const [problem, say] = useState('')
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [dragging, drag] = useState(false)
  const stopping = useRef<AbortController>(undefined)
  const field = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)

  const seen = useMemo(() => accounts.filter((a) => has(scope, a)), [accounts, scope])
  // Where a post goes that names no account: those picked last time, or the only
  // one of its platform.
  const [picked, pick] = useState<string[]>()
  const usual = useMemo(() => {
    if (picked) return picked.filter((id) => seen.some((a) => a.id === id))
    const d = withUsual(empty, user, seen)
    return platforms.flatMap((p) => channelsFor(d, p, seen).map((c) => c.id))
  }, [picked, seen, user])
  const toggle = (a: Account) => {
    const next = usual.includes(a.id)
      ? usual.filter((id) => id !== a.id)
      : [...usual, a.id]
    const channels = (ids: string[]) =>
      seen
        .filter((x) => ids.includes(x.id))
        .map((x) => ({ provider: x.provider, id: x.id, custom: null }))
    learn(user, a.provider, channels(usual), channels(next))
    pick(next)
  }

  const sent = useMemo(() => jobs.filter((j) => j.post === work.post), [jobs, work.post])
  const used = clip ?? (sent.length ? work.clip : undefined)
  const reload = async () => {
    const next = await api('/memories')
    setReady(next.ready)
    setMemories(next.memories)
  }
  useEffect(() => {
    patiently(reload).catch((e) => say(e.message))
  }, [])

  // What goes along with a message, as it is when it's sent.
  const around = useRef({})
  around.current = {
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    accounts: [
      ...new Set([
        ...seen.map((a) => a.id),
        ...(work.plan?.destinations.map((d) => d.account) ?? []),
      ]),
    ],
    usual,
    video: used ? { id: used.video?.id, name: used.name.slice(0, 255) } : null,
    plan: work.plan ?? null,
    scheduled: sent.some((j) => j.status === 'scheduled'),
  }
  const [transport] = useState(
    () =>
      new DefaultChatTransport<ChatMessage>({
        api: '/api/chat',
        fetch: stream,
        prepareSendMessagesRequest: ({ messages }) => ({
          body: { ...around.current, messages: wordsOf(messages) },
        }),
      }),
  )
  const { messages, sendMessage, setMessages, regenerate, status, stop, error, clearError } =
    useChat<ChatMessage>({ transport })
  const thinking = status === 'submitted' || status === 'streaming'

  // Also after an answer was stopped, or all it tried was refused.
  const latest = messages.at(-1)
  const nothing =
    !!latest &&
    !thinking &&
    !error &&
    (latest.role === 'user' ||
      !latest.parts.some(
        (p) =>
          (p.type === 'text' && p.text.trim()) ||
          ('state' in p && p.state === 'output-available'),
      ))

  // A new plan takes the place of the one on the card.
  const handled = useRef(new Set<string>())
  useEffect(() => {
    const last = messages.at(-1)
    if (last?.role !== 'assistant') return
    for (const p of last.parts) {
      if (!('toolCallId' in p) || p.state !== 'output-available') continue
      if (handled.current.has(p.toolCallId)) continue
      handled.current.add(p.toolCallId)
      if (p.type === 'tool-plan_post') {
        const { plan } = p.output
        setWork((w) => ({ ...w, plan, message: last.id }))
        setProblems({})
      } else patiently(reload).catch((e) => say(e.message))
    }
  }, [messages])

  const shown = messages.length
  useEffect(() => {
    if (!active || !shown) return
    // After the page went to the top, as it does for every view.
    const frame = requestAnimationFrame(() => {
      const card = thread.current?.querySelector('[data-last] .plan')
      if (card) card.scrollIntoView({ block: 'start', behavior: 'instant' })
      else end.current?.scrollIntoView({ block: 'end', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [active, shown, status, work.message])

  const clips = useRef<string[]>([])
  useEffect(
    () => () => {
      stopping.current?.abort()
      clips.current.forEach((url) => URL.revokeObjectURL(url))
    },
    [],
  )
  function detach() {
    stopping.current?.abort()
    stopping.current = undefined
    report(undefined)
    attach(undefined)
  }
  async function add(f?: File) {
    if (!f || busy) return
    const refused = refuseFile(f)
    if (refused) return say(refused)
    detach()
    say('')
    // Another video after a post went out is another post.
    if (sent.length) setWork(begin())
    const url = URL.createObjectURL(f)
    clips.current.push(url)
    attach({ name: f.name, url })
    field.current?.focus()
    const controller = new AbortController()
    stopping.current = controller
    try {
      const video: Video = await upload(
        f,
        (step) => controller.signal.aborted || report(step),
        controller.signal,
      )
      if (controller.signal.aborted) return
      attach({ name: f.name, url, video })
    } catch (e) {
      if (controller.signal.aborted) return
      attach(undefined)
      say((e as Error).message)
    }
    report(undefined)
  }
  function submit() {
    const next = text.trim()
    if (!next || thinking || busy) return
    type('')
    say('')
    clearError()
    void sendMessage({ text: next })
  }
  function restart() {
    void stop()
    detach()
    setMessages([])
    clearError()
    setWork(begin())
    setProblems({})
    say('')
    field.current?.focus()
  }

  const content = JSON.stringify([work.plan, used?.video?.id])
  const unsaved = content !== work.saved
  async function save() {
    const snapshot = toDraft(work.plan!, accounts, used!.video!.id)
    const { updated } = await api(
      `/posts/${work.post}?base=${work.base}`,
      snapshot,
      'PUT',
    )
    setWork((w) => ({ ...w, base: updated, saved: content, clip: used }))
    return snapshot
  }
  async function run(fn: () => Promise<void>) {
    lock(true)
    say('')
    setProblems({})
    try {
      await fn()
    } catch (e) {
      const { message, status } = e as Error & { status?: number }
      say(
        status === 409
          ? 'This post was changed outside this chat. Open it from Drafts or Scheduled to go on.'
          : message,
      )
    } finally {
      lock(false)
    }
  }
  const confirm = () =>
    run(async () => {
      const plan = work.plan!
      const snapshot = await save()
      // With the versions they have now.
      const before = (await refresh()).filter((j) => j.post === work.post)
      const changes = changesFor(rowsOf(plan, accounts, before), accounts, before)
      const failed: Record<string, string> = {}
      const targets: Target[] = []
      try {
        for (const c of changes) {
          if (c.kind === 'cancel') {
            // These come last. One whose replacement was refused stays, or
            // nothing would go out at all.
            if (Object.keys(failed).length) {
              say(`${c.label.trim()} stays scheduled until the rest goes through.`)
              continue
            }
            await api(
              '/jobs/' + c.job.id,
              { action: 'cancel', version: c.job.version },
              'PATCH',
            ).catch((e) => say(`${c.label.trim()}: ${e.message}`))
            continue
          }
          const { provider, external, label, id } = c.row.account
          const due = c.due
          try {
            await (c.kind === 'post'
              ? api('/jobs', {
                  post: work.post,
                  provider,
                  external,
                  snapshot,
                  confirm: true,
                  due,
                })
              : api(
                  '/jobs/' + c.job.id,
                  { action: c.kind, version: c.job.version, snapshot, due },
                  'PATCH',
                ))
            if (!due)
              targets.push({
                provider,
                external,
                label,
                before: c.kind === 'post' ? undefined : c.job.version,
              })
          } catch (e) {
            failed[id] = (e as Error).message
          }
        }
      } finally {
        setProblems(failed)
        // Asked about again soon, and must not hide how sending went.
        await refresh().catch(() => {})
      }
      if (!Object.keys(failed).length) attach(undefined)
      if (targets.length) watch(work.post, targets)
    })
  const goOn = () =>
    run(async () => {
      if (unsaved) await save()
      await refresh().catch(() => {})
      open(work.post)
    })

  const card = work.plan && (
    <PlanCard
      key={work.post}
      plan={work.plan}
      change={(plan) => {
        setWork((w) => ({ ...w, plan }))
        setProblems({})
      }}
      accounts={accounts}
      jobs={sent}
      unsaved={unsaved}
      video={used?.video}
      source={used?.url}
      uploading={!!used && !used.video}
      demo={demo}
      paused={paused}
      busy={busy || thinking}
      sending={busy}
      problems={problems}
      confirm={confirm}
      open={goOn}
      remember={(text) =>
        api('/memories', { text })
          .then(reload)
          .then(
            () => true,
            (e) => {
              say(e.message)
              return false
            },
          )
      }
    />
  )

  return (
    <section
      className={page + 'flex min-h-full flex-col pb-0! [--content:720px]'}
      hidden={!active}
      onDragOver={(e) => {
        e.preventDefault()
        drag(true)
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
        void add(e.dataTransfer.files[0])
      }}
    >
      <Head title="Chat">
        {messages.length > 0 && (
          <button type="button" className="quiet" disabled={busy} onClick={restart}>
            <Plus />
            New chat
          </button>
        )}
        <button type="button" className="secondary" onClick={() => showMemories(true)}>
          Memory
          {memories.length > 0 && (
            <span className="text-muted tabular-nums">{memories.length}</span>
          )}
        </button>
      </Head>
      <div
        ref={thread}
        className="thread flex w-full min-w-0 flex-1 flex-col gap-4 pb-6"
        role="log"
        aria-label="Conversation"
      >
        {messages.length === 0 && (
          <div className="my-auto grid grid-cols-1 gap-4 py-8">
            <div className="grid gap-1 text-center">
              <h2 className="text-[1.25rem]!">What do you want to post?</h2>
              <p className="text-balance">
                Drop in a video and say where and when. You check everything before
                it goes out.
              </p>
            </div>
            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
              {ideas.map((idea) => (
                <li key={idea}>
                  <button
                    type="button"
                    className="w-full justify-start rounded-card border border-line bg-surface px-3.5 py-2.5 text-start font-[450] text-muted hover:bg-soft"
                    onClick={() => {
                      type(idea)
                      field.current?.focus()
                    }}
                  >
                    {idea.trim() + (idea.endsWith(' ') ? '…' : '')}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {messages.map((m) => {
          if (m.role === 'user')
            return (
              <p
                key={m.id}
                className={bubble + ' self-end bg-soft text-ink'}
                dir="auto"
              >
                {m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')}
              </p>
            )
          return (
            <div
              key={m.id}
              data-last={m === latest ? '' : undefined}
              className="grid min-w-0 grid-cols-1 gap-3"
            >
              {m.parts.map((p, i) => {
                if (p.type === 'text')
                  return (
                    p.text.trim() && (
                      // Parts only ever join at the end.
                      <p key={i} className="whitespace-pre-wrap text-ink" dir="auto">
                        {p.text}
                      </p>
                    )
                  )
                if (!('toolCallId' in p) || p.state !== 'output-available') return null
                if (p.type === 'tool-plan_post')
                  return (
                    p.output.note && (
                      <p key={p.toolCallId} className="text-ink" dir="auto">
                        {p.output.note}
                      </p>
                    )
                  )
                return (
                  <p
                    key={p.toolCallId}
                    className="flex flex-wrap items-center gap-x-2 text-caption"
                  >
                    <span dir="auto">
                      {p.type === 'tool-save_memory'
                        ? `Saved to memory: ${p.output.text}`
                        : 'Removed from memory.'}
                    </span>
                    <button
                      type="button"
                      className="link tap"
                      onClick={() => showMemories(true)}
                    >
                      See memory
                    </button>
                  </p>
                )
              })}
              {m.id === work.message
                ? card
                : m.parts.some(
                    (p) => p.type === 'tool-plan_post' && p.state === 'output-available',
                  ) && <small>This plan was changed or replaced since.</small>}
            </div>
          )
        })}
        {thinking && (
          <p className="text-caption" role="status">
            Thinking…
          </p>
        )}
        {nothing && (
          <p className="text-ink">
            No plan came out of that. Say where and when it should go out.
          </p>
        )}
        {error && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert">{error.message}</p>
            <button type="button" className="secondary" onClick={() => void regenerate()}>
              Try again
            </button>
          </div>
        )}
        <div ref={end} className="h-px scroll-mb-60" />
      </div>
      <div className="sticky bottom-0 z-2 w-full bg-main pb-4 max-md:bottom-(--bar) max-md:pb-2">
        <p role="alert" className="mb-2">
          {problem}
        </p>
        {ready === false && (
          <p className="mb-2">
            The assistant isn’t set up on PostDrop yet. You can post from{' '}
            <a className="link" href="#create">
              Create
            </a>
            .
          </p>
        )}
        <form
          className={
            'prompt grid min-w-0 grid-cols-1 gap-2 rounded-card border bg-control p-2 shadow-lift focus-within:border-focus ' +
            (dragging ? 'dragging border-focus bg-tint' : 'border-line')
          }
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          {clip && (
            <div className="grid grid-cols-1 gap-1.5 rounded-control bg-soft py-1 pr-1 pl-3">
              <div className="flex min-w-0 items-center gap-2">
                <b className="min-w-0 flex-1 truncate" dir="auto">
                  <FileName key={clip.url}>{clip.name}</FileName>
                </b>
                <small className="flex-none tabular-nums">
                  {clip.video
                    ? `${clip.video.duration.toFixed(1)}s`
                    : step && describe(step)}
                </small>
                <button
                  type="button"
                  className="menu flex-none"
                  aria-label={clip.video ? 'Remove video' : 'Cancel upload'}
                  disabled={busy}
                  onClick={detach}
                >
                  <X />
                </button>
              </div>
              {!clip.video && (
                <div className="pr-2 pb-1.5">
                  <ProgressBar
                    label="Upload"
                    part={step?.phase === 'sending' ? step.percent : undefined}
                  />
                </div>
              )}
            </div>
          )}
          <textarea
            ref={field}
            aria-label="Message"
            className="field-sizing-content max-h-[min(calc(8lh+16px),35dvh)] min-h-11! resize-none border-0! bg-transparent!"
            dir="auto"
            placeholder={
              dragging ? 'Drop your video here' : 'Post this on Instagram at 10 PM…'
            }
            maxLength={4000}
            value={text}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              // Enter also picks a word while writing Japanese or Chinese.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              submit()
            }}
          />
          <div className="flex min-w-0 items-end gap-2 max-md:flex-wrap max-md:justify-between">
            <label className="picker secondary flex-none">
              <CloudUpload />
              {clip ? 'Replace' : 'Video'}
              <input
                type="file"
                aria-label={clip ? 'Replace video' : 'Add video'}
                accept="video/mp4,video/quicktime,.mov"
                disabled={busy}
                onChange={(e) => {
                  void add(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            <div
              className="flex max-h-20 min-w-0 flex-1 flex-wrap gap-1.5 overflow-y-auto max-md:-order-1 max-md:basis-full"
              role="group"
              aria-label="Post to, unless you say otherwise"
            >
              {seen.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="min-h-8.5 max-w-[min(176px,100%)] min-w-0 rounded-control border border-transparent px-2 text-caption font-[480] text-muted hover:bg-soft aria-pressed:border-line aria-pressed:bg-soft aria-pressed:text-ink max-md:min-h-9.5"
                  aria-pressed={usual.includes(a.id)}
                  title={a.label.trim()}
                  onClick={() => toggle(a)}
                >
                  <PlatformIcon name={a.provider} />
                  <bdi className="truncate">{a.label.trim()}</bdi>
                </button>
              ))}
              {!seen.length && (
                <button type="button" className="quiet" onClick={manage}>
                  Connect an account
                </button>
              )}
            </div>
            {thinking ? (
              <button
                type="button"
                className="secondary size-8.5 flex-none p-0! max-md:size-9.5"
                aria-label="Stop"
                onClick={() => void stop()}
              >
                <i className="size-3 rounded-xs bg-ink" />
              </button>
            ) : (
              <button
                className="primary size-8.5 flex-none p-0! max-md:size-9.5"
                aria-label="Send"
                disabled={!text.trim() || busy || ready === false}
              >
                <ArrowUp />
              </button>
            )}
          </div>
        </form>
      </div>
      {managing && (
        <MemoryDialog
          memories={memories}
          reload={reload}
          close={() => showMemories(false)}
        />
      )}
    </section>
  )
}
