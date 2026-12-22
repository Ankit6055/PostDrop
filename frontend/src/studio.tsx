import { ThemeButton } from './theme'
import { Brand, PlatformIcon } from './brand'
import {
  CloudUpload,
  FileVideo,
  LayoutGrid,
  Plus,
  Save,
  UserRound,
  X,
} from 'lucide-react'
import { Dashboard } from './dashboard'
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

function Studio({ name }: { name: string }) {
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
    window.scrollTo(0, 0)
  }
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
      <label className="picker">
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
  return (
    <div className="studio">
      <header>
        <Brand />
        <nav>
          <a href="#dashboard">
            <LayoutGrid />
            Dashboard
          </a>
          <a href="#drafts">
            <FileVideo />
            Drafts
          </a>
        </nav>
        <ThemeButton />

        <button
          className="profile"
          aria-label={name + ' · Account'}
          onClick={() => {
            location.hash = 'account'
            location.reload()
          }}
        >
          <UserRound />
          <span>{name}</span>
        </button>
      </header>

      <div className="bar intro">
        <h1>Composer</h1>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => run(() => open())}
        >
          <Plus />
          New draft
        </button>
      </div>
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
                <video controls playsInline src={'/api/media/' + video.id} />
                <b>{video.name}</b>
                <small>
                  {video.width} × {video.height} · {video.duration.toFixed(1)}s
                </small>
              </>
            ) : (
              <>
                <div aria-hidden className="mini-fan">
                  <span className="still photo0" />
                  <span className="still photo2" />
                  <span className="still photo1" />
                </div>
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
          {accounts && <Connections data={accounts} refresh={refresh} />}
        </aside>
        <div className="editor">
          <section className="channel">
            <label className="destination">
              <input
                type="checkbox"
                checked={d.instagram}
                onChange={(e) => edit({ instagram: e.target.checked })}
              />{' '}
              <PlatformIcon name="instagram" />
              Instagram Reel
            </label>
            {d.instagram && (
              <>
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
                        <button onClick={() => setExtra(null)}>
                          Remove {extra.name}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
          <section className="channel">
            <label className="destination">
              <input
                type="checkbox"
                checked={d.youtube}
                onChange={(e) => edit({ youtube: e.target.checked })}
              />{' '}
              <PlatformIcon name="youtube" />
              YouTube Short
            </label>
            {d.youtube && (
              <>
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
              </>
            )}
          </section>
          <button className="save" onClick={() => run(save)}>
            <Save />
            Save draft
          </button>
        </div>
        {accounts && video && (
          <div className="deliveries">
            <h2>Publishing</h2>
            {platforms
              .filter(
                (p) =>
                  d[p] || jobs.some((j) => j.post === id && j.provider === p),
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
                      say(skipSave ? 'Job updated.' : 'Destination submitted.')
                    })
                  }
                />
              ))}
          </div>
        )}
      </fieldset>
      {message && (
        <div role="status">
          {message}
          <button aria-label="Dismiss message" onClick={() => say('')}>
            <X />
          </button>
        </div>
      )}
      <Dashboard
        jobs={jobs}
        posts={posts}
        busy={busy}
        open={(key) => run(() => open(key))}
      />
      <h2 id="drafts">
        <FileVideo />
        Drafts
      </h2>
      {posts.length === 0 && (
        <p>Save your first video above to reopen it here.</p>
      )}
      {posts.map((p) => (
        <DraftRow
          key={p.id}
          post={p}
          busy={busy}
          active={jobs.some(
            (j) =>
              j.post === p.id &&
              ['scheduled', 'uploading', 'processing'].includes(j.status),
          )}
          open={() => run(() => open(p.id))}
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
  )
}
export function mountStudio(el: HTMLElement, name: string) {
  createRoot(el).render(<Studio name={name} />)
}
