import { CloudUpload, FileVideo, Plus, X } from 'lucide-react'
import '@fontsource-variable/inter'
import { Posts } from './dashboard'
import { AccountPage, type SignOut, type User } from './account'
import { go, Sidebar, toTop, useView } from './sidebar'
import { Empty, Head } from './page'
import { DraftRow } from './drafts'
import { isActive, Publishing, type Job } from './delivery'
import { Connections, expired, type Accounts } from './accounts'
import { ChannelCard } from './channel'
import { empty, settle, type Draft, type Post } from './draft'
import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef } from 'react'
import { api, endSession, upload } from './api'
import './studio.css'
export type Video = {
  id: string
  name: string
  width: number
  height: number
  duration: number
  instagram: string
  youtube: string
}
// Tells whether the composer still matches what was opened or saved.
const content = (d: Draft, video?: Video | null, extra?: Video | null) =>
  JSON.stringify([d, video?.id, extra?.id])

function Studio({ user, signOut }: { user: User; signOut: SignOut }) {
  const view = useView()
  const [accounts, update] = useState<Accounts>()
  const refresh = async () => update(await api('/accounts'))
  const [jobs, setJobs] = useState<Job[]>([])
  const reload = async () => setJobs(await api('/jobs'))
  useEffect(() => {
    const check = () => reload().catch((e) => say(e.message))
    check()
    const timer = setInterval(check, 5000)
    return () => clearInterval(timer)
  }, [])
  // A job that loses its grant also flags the account.
  const blocked = jobs.filter((j) => j.status === 'attention').length
  useEffect(() => {
    if (blocked) refresh().catch((e) => say(e.message))
  }, [blocked])
  const [posts, setPosts] = useState<Post[]>([])
  const [id, setId] = useState(() => crypto.randomUUID() as string)
  const [d, set] = useState(empty)
  const [preview, showPreview] = useState('')
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  const [video, setVideo] = useState<Video | null>(null),
    [extra, setExtra] = useState<Video | null>(null)
  const [kept, keep] = useState(() => content(empty))
  const [busy, lock] = useState(false),
    [message, say] = useState(''),
    [progress, report] = useState(-1)
  useEffect(() => {
    if (!message) return
    const timeout = setTimeout(() => say(''), 8000)
    return () => clearTimeout(timeout)
  }, [message])
  const load = async () => setPosts(await api('/posts'))
  useEffect(() => {
    refresh().catch((e) => say(e.message))
    load().catch((e) => say(e.message))
  }, [])
  async function run(fn: () => Promise<void>) {
    lock(true)
    say('')
    try {
      await fn()
    } catch (e) {
      say((e as Error).message)
    } finally {
      lock(false)
      report(-1)
      showPreview('')
    }
  }
  function edit(next: Partial<Draft>) {
    set({ ...d, ...next })
    say('')
  }
  async function open(key?: string) {
    const p = key ? await api('/posts/' + key) : null
    const draft = { ...empty, ...p?.draft }
    setId(key || crypto.randomUUID())
    set(draft)
    setVideo(p?.video || null)
    setExtra(p?.extra || null)
    keep(content(draft, p?.video, p?.extra))
    toTop()
  }
  const reopen = (key: string) =>
    run(async () => {
      await open(key)
      go('create')
    })
  const settled = settle(d, accounts?.accounts)
  async function save() {
    if (!video || (!d.instagram && !d.youtube))
      throw Error('Choose a video and at least one destination.')
    await api(
      '/posts/' + id,
      { ...settled, original: video.id, alternate: extra?.id ?? null },
      'PUT',
    )
    set(settled)
    keep(content(settled, video, extra))
    await load()
    say('Draft saved.')
  }
  const uploading = progress >= 0
  const unsaved = content(d, video, extra) !== kept
  const [leaving, leave] = useState(false)
  const farewell = useRef<HTMLDialogElement>(null)
  async function depart() {
    farewell.current?.close()
    leave(true)
    const failure = await endSession(signOut, '/sign-in')
    if (!failure) return
    say(failure)
    leave(false)
  }
  const askToLeave = () =>
    uploading || unsaved ? farewell.current?.showModal() : depart()
  const [dragging, drag] = useState(false)
  function selectFile(f: File | undefined, alt = false) {
    if (!f || busy) return
    run(async () => {
      if (!alt) showPreview(URL.createObjectURL(f))
      report(0)
      const v = await upload(f, report)
      if (alt) setExtra(v)
      else {
        setVideo(v)
        setExtra(null)
      }
    })
  }
  function picker(alt = false) {
    const current = alt ? extra : video
    return (
      <label className={current || alt ? 'picker secondary' : 'picker primary'}>
        <CloudUpload />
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
    (accounts.pending.length > 0 || accounts.accounts.some(expired))
  return (
    <div className="studio">
      <Sidebar
        view={view}
        name={user.name}
        leaving={leaving}
        signOut={askToLeave}
        badges={{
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
        }}
      />
      <div className="view">
        <section hidden={view !== 'create'}>
          <Head
            title={posts.some((p) => p.id === id) ? 'Edit draft' : 'Create'}
          >
            <button
              className="quiet"
              disabled={busy}
              onClick={() => run(() => open())}
            >
              <Plus />
              New draft
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => run(save)}
            >
              Save draft
            </button>
          </Head>
          <fieldset className="composer" disabled={busy}>
            <aside>
              <div
                className={
                  'preview' +
                  (dragging ? ' dragging' : '') +
                  (video || preview ? ' loaded' : '')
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
                {preview ? (
                  <video controls playsInline src={preview} />
                ) : video ? (
                  <>
                    <video
                      controls
                      playsInline
                      src={'/api/media/' + video.id}
                    />
                    <b>{video.name}</b>
                    <small>
                      {video.width} × {video.height} ·{' '}
                      {video.duration.toFixed(1)}s
                    </small>
                  </>
                ) : (
                  <>
                    <FileVideo />
                    <h2>{dragging ? 'Drop to upload' : 'Add your video'}</h2>
                    <p>Drop an MP4 or MOV here</p>
                  </>
                )}
                {picker()}
                {progress >= 0 ? (
                  <>
                    <progress value={progress} max={100} />
                    {progress === 100 ? 'Checking video…' : progress + '%'}
                  </>
                ) : (
                  <small>Select the same file to resume an upload.</small>
                )}
              </div>
            </aside>
            <div className="editor">
              <ChannelCard
                key={id + 'instagram'}
                p="instagram"
                d={d}
                edit={edit}
                accounts={accounts?.accounts ?? []}
                problem={(extra || video)?.instagram}
              >
                {video && (
                  <div>
                    {picker(true)}{' '}
                    {extra && (
                      <>
                        <video controls src={'/api/media/' + extra.id} />
                        <button
                          className="quiet"
                          onClick={() => setExtra(null)}
                        >
                          Remove {extra.name}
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
                edit={edit}
                accounts={accounts?.accounts ?? []}
                problem={video?.youtube}
              />
            </div>
            {accounts && video && (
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
                unsaved={unsaved}
                submit={(fn, skipSave) =>
                  run(async () => {
                    if (!skipSave) await save()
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
          </fieldset>
        </section>
        {view === 'scheduled' && (
          <Posts
            key="scheduled"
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
            jobs={jobs}
            posts={posts}
            accounts={accounts?.accounts}
            busy={busy}
            open={reopen}
          />
        )}
        {view === 'drafts' && (
          <section>
            <Head title="Drafts" />
            {posts.length ? (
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
            )}
          </section>
        )}
        {view === 'connections' && (
          <section>
            <Head title="Connected accounts" />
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
          <section>
            <Head title="Your account" />
            <AccountPage user={user} leaving={leaving} signOut={askToLeave} />
          </section>
        )}
      </div>
      <dialog className="review" ref={farewell} aria-label="Sign out">
        <h2>
          {uploading
            ? 'Sign out during the upload?'
            : 'Sign out without saving?'}
        </h2>
        {uploading && (
          <p>
            The upload will stop. To resume it, sign in and select the same file
            again.
          </p>
        )}
        {unsaved && <p>Your unsaved changes to this post will be lost.</p>}
        <div className="bar">
          <button
            type="button"
            className="secondary"
            onClick={() => farewell.current?.close()}
          >
            Stay signed in
          </button>
          <button type="button" className="primary danger" onClick={depart}>
            Sign out
          </button>
        </div>
      </dialog>
      {message && (
        <div role="status">
          {message}
          <button aria-label="Dismiss message" onClick={() => say('')}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
export function mountStudio(el: HTMLElement, user: User, signOut: SignOut) {
  createRoot(el).render(<Studio user={user} signOut={signOut} />)
}
