import { PlatformIcon } from './brand'
import { CloudUpload, FileVideo, Plus, X } from 'lucide-react'
import '@fontsource-variable/inter'
import { isActive, Posts } from './dashboard'
import { AccountPage, type SignOut, type User } from './account'
import { go, Sidebar, toTop, useView } from './sidebar'
import { Empty, Head } from './page'
import { DraftRow } from './drafts'
import { Delivery, type Job } from './delivery'
import { platforms } from './accounts'
import { Connections, type Accounts } from './accounts'
import { createRoot } from 'react-dom/client'
import { useState, useEffect } from 'react'
import { api, upload } from './api'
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
const empty = {
  instagram: true,
  youtube: true,
  caption: '',
  title: '',
  description: '',
  privacy: '',
  audience: '',
}
export type Draft = typeof empty
export type Post = { id: string; name: string; draft: Draft; updated: number }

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
    setId(key || crypto.randomUUID())
    set(p?.draft || empty)
    setVideo(p?.video || null)
    setExtra(p?.extra || null)
    toTop()
  }
  const reopen = (key: string) =>
    run(async () => {
      await open(key)
      go('create')
    })
  async function save() {
    if (!video || (!d.instagram && !d.youtube))
      throw Error('Choose a video and at least one destination.')
    await api(
      '/posts/' + id,
      { ...d, original: video.id, alternate: extra?.id ?? null },
      'PUT',
    )
    await load()
    say('Draft saved.')
  }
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
    (accounts.pending.length > 0 || accounts.accounts.some((a) => a.problem))
  return (
    <div className="studio">
      <Sidebar
        view={view}
        name={user.name}
        badges={{
          create: progress >= 0 && {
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
              <section className="card channel">
                <label className="strip destination">
                  <input
                    type="checkbox"
                    checked={d.instagram}
                    onChange={(e) => edit({ instagram: e.target.checked })}
                  />{' '}
                  <PlatformIcon name="instagram" />
                  Instagram Reel
                </label>
                {d.instagram && (
                  <div className="body">
                    <label>
                      Caption
                      <textarea
                        placeholder="Write your Reel caption…"
                        maxLength={2200}
                        rows={2}
                        value={d.caption}
                        onChange={(e) => edit({ caption: e.target.value })}
                      />
                    </label>
                    <strong role="alert">{(extra || video)?.instagram}</strong>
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
                  </div>
                )}
              </section>
              <section className="card channel">
                <label className="strip destination">
                  <input
                    type="checkbox"
                    checked={d.youtube}
                    onChange={(e) => edit({ youtube: e.target.checked })}
                  />{' '}
                  <PlatformIcon name="youtube" />
                  YouTube Short
                </label>
                {d.youtube && (
                  <div className="body">
                    <strong role="alert">{video?.youtube}</strong>
                    <label>
                      Title
                      <input
                        placeholder="Give your Short a title"
                        maxLength={100}
                        value={d.title}
                        onChange={(e) => edit({ title: e.target.value })}
                      />
                    </label>
                    <label>
                      Description
                      <textarea
                        rows={2}
                        placeholder="Tell viewers more about this video…"
                        maxLength={5000}
                        value={d.description}
                        onChange={(e) => edit({ description: e.target.value })}
                      />
                    </label>
                    <div className="choices">
                      <label>
                        Visibility
                        <select
                          value={d.privacy}
                          onChange={(e) => edit({ privacy: e.target.value })}
                        >
                          <option value="">Choose visibility</option>
                          {['private', 'unlisted', 'public'].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Made for kids?
                        <select
                          value={d.audience}
                          onChange={(e) => edit({ audience: e.target.value })}
                        >
                          <option value="">Choose audience</option>
                          <option value="kids">Yes</option>
                          <option value="general">No</option>
                        </select>
                      </label>
                    </div>
                  </div>
                )}
              </section>
            </div>
            {accounts && video && (
              <div className="deliveries">
                <h2>Publishing</h2>
                {platforms
                  .filter(
                    (p) =>
                      d[p] ||
                      jobs.some((j) => j.post === id && j.provider === p),
                  )
                  .map((p) => (
                    <Delivery
                      key={id + p}
                      p={p}
                      post={id}
                      snapshot={{
                        ...d,
                        original: video.id,
                        alternate: extra?.id ?? null,
                      }}
                      problem={((p === 'instagram' && extra) || video)[p]}
                      demo={accounts.mode === 'demo'}
                      account={accounts.accounts.find((a) => a.provider === p)}
                      job={jobs.find((j) => j.post === id && j.provider === p)}
                      submit={(fn, skipSave) =>
                        run(async () => {
                          if (!skipSave) await save()
                          await fn()
                          await reload()
                          say(
                            skipSave
                              ? 'Job updated.'
                              : 'Destination submitted.',
                          )
                        })
                      }
                    />
                  ))}
              </div>
            )}
          </fieldset>
        </section>
        {view === 'scheduled' && (
          <section>
            <Head title="Scheduled" />
            <Posts jobs={jobs} posts={posts} busy={busy} open={reopen} />
          </section>
        )}
        {view === 'history' && (
          <section>
            <Head title="History" />
            <Posts past jobs={jobs} posts={posts} busy={busy} open={reopen} />
          </section>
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
            {accounts && <Connections data={accounts} refresh={refresh} />}
          </section>
        )}
        {view === 'account' && (
          <section>
            <Head title="Your account" />
            <AccountPage user={user} signOut={signOut} />
          </section>
        )}
      </div>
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
