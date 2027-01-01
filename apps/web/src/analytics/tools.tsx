import { Captions as CaptionsIcon, Check, CloudUpload, EyeOff, PlaylistAdd, Reply, Send } from '../shared/icons'
import { useEffect, useState, type ReactNode } from 'react'
import {
  byteLength,
  fitsYouTube,
} from '../../../api/src/publishing/text'
import type {
  Caption,
  Comment,
  Comments as Page,
  Details,
  Playlist,
} from '../../../api/src/videos/types'
import { Tags } from '../compose/options'
import { api } from '../shared/api'
import { Choice } from '../shared/choice'
import { field, Segments, when } from '../shared/page'
import { Bone, Loading } from '../shared/skeleton'
import { below, Notice, Panel } from './parts'

// What a creator can do with one video on YouTube. All of it is read when it's
// opened, and none of it is kept.
function useAsk<T>(path: string) {
  const [answer, set] = useState<{ path: string; data?: T; error?: string }>()
  const [tries, again] = useState(0)
  useEffect(() => {
    let left = false
    api(path).then(
      (data) => left || set({ path, data }),
      (e) => left || set({ path, error: e.message }),
    )
    return () => {
      left = true
    }
  }, [path, tries])
  const mine = answer?.path === path ? answer : undefined
  return {
    data: mine?.data,
    error: mine?.error,
    change: (data: T) => set({ path, data }),
    retry: () => {
      set(undefined)
      again((n) => n + 1)
    },
  }
}
// Runs one change at a time, and says how it went.
function useChange() {
  const [busy, set] = useState(false)
  const [said, say] = useState<{ ok: boolean; text: string }>()
  return {
    busy,
    clear: () => say(undefined),
    run: async (change: () => Promise<unknown>, done: string) => {
      set(true)
      say(undefined)
      try {
        await change()
        say({ ok: true, text: done })
        return true
      } catch (e) {
        say({ ok: false, text: (e as Error).message })
        return false
      } finally {
        set(false)
      }
    },
    note: (
      <span
        className={
          'text-caption empty:hidden ' +
          (said?.ok ? 'text-success' : 'text-danger')
        }
        role="status"
      >
        {said?.text}
      </span>
    ),
  }
}
const Waiting = ({ what }: { what: string }) => (
  <Loading what={what} className="grid grid-cols-1 gap-3 py-2">
    <Bone className="h-2.5 w-44" />
    <Bone className="h-2.5 w-60" after={1} />
    <Bone className="h-2.5 w-36" after={2} />
  </Loading>
)
function Ready<T>({
  ask,
  what,
  children,
}: {
  ask: { data?: T; error?: string; retry: () => void }
  what: string
  children: (data: T) => ReactNode
}) {
  if (ask.error) return <Notice retry={ask.retry}>{ask.error}</Notice>
  return ask.data ? children(ask.data) : <Waiting what={what} />
}

const said = 'whitespace-pre-wrap wrap-anywhere text-ink'
const Who = ({ name, at }: { name: string; at: number }) => (
  <small>
    <b className="text-ink">
      <bdi>{name}</bdi>
    </b>{' '}
    · {when(at)}
  </small>
)
function Thread({
  comment: c,
  held,
  path,
  gone,
}: {
  comment: Comment
  held: boolean
  path: string
  gone: () => void
}) {
  const [answering, answer] = useState(false)
  const [text, type] = useState('')
  const [sent, add] = useState<string[]>([])
  const { busy, run, note } = useChange()
  const judge = (status: 'published' | 'rejected') =>
    run(() => api(path + '/moderation', { comment: c.id, status }), '').then(
      (ok) => ok && gone(),
    )
  return (
    <li className="grid grid-cols-1 justify-items-start gap-1.5 py-3 not-first:border-t not-first:border-line">
      <Who name={c.author} at={c.at} />
      <p className={said} dir="auto">
        {c.text}
      </p>
      {(c.replies.length > 0 || sent.length > 0) && (
        <ul className="grid w-full grid-cols-1 gap-2 border-l-2 border-line pl-3">
          {c.replies.map((r) => (
            <li key={r.id}>
              <Who name={r.author} at={r.at} />
              <p className={said} dir="auto">
                {r.text}
              </p>
            </li>
          ))}
          {sent.map((text, i) => (
            <li key={i}>
              <small>You · just now</small>
              <p className={said} dir="auto">
                {text}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {c.likes > 0 && (
          <small className="mr-2">
            {c.likes.toLocaleString()} {c.likes === 1 ? 'like' : 'likes'}
          </small>
        )}
        {held && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => judge('published')}
          >
            <Check />
            Approve
          </button>
        )}
        {!held && c.open && (
          <button
            type="button"
            className="quiet"
            aria-expanded={answering}
            onClick={() => answer(!answering)}
          >
            <Reply />
            Reply
          </button>
        )}
        <button
          type="button"
          className="quiet"
          disabled={busy}
          onClick={() => judge('rejected')}
        >
          <EyeOff />
          Hide
        </button>
      </div>
      {answering && (
        <form
          className="grid w-full grid-cols-1 gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            const reply = text.trim()
            if (!reply) return
            const ok = await run(
              () => api(path + '/replies', { comment: c.id, text: reply }),
              'Your reply is on YouTube.',
            )
            if (!ok) return
            add([...sent, reply])
            type('')
            answer(false)
          }}
        >
          <textarea
            aria-label={'Your reply to ' + c.author}
            dir="auto"
            rows={2}
            maxLength={5000}
            value={text}
            onChange={(e) => type(e.target.value)}
          />
          <button
            className={'primary ' + below}
            disabled={busy || !text.trim()}
          >
            <Send />
            Post reply
          </button>
        </form>
      )}
      {note}
    </li>
  )
}
export function Comments({ path }: { path: string }) {
  const [shown, show] = useState('')
  const base = path + '/comments' + (shown ? '?held=1' : '')
  const ask = useAsk<Page>(base)
  const { busy, run, note } = useChange()
  return (
    <Panel
      title="Comments"
      wide
      tools={
        <Segments
          label="Show"
          choices={{ '': 'Public', held: 'Held for review' }}
          value={shown}
          choose={show}
        />
      }
    >
      <Ready ask={ask} what="comments">
        {({ comments, next }) => (
          <>
            {!comments.length && (
              <p className="py-2.5">
                {shown ? 'Nothing is waiting for you.' : 'No comments yet.'}
              </p>
            )}
            <ul className="comments grid grid-cols-1">
              {comments.map((c) => (
                <Thread
                  key={c.id}
                  comment={c}
                  held={!!shown}
                  path={path}
                  gone={() =>
                    ask.change({
                      next,
                      comments: comments.filter((x) => x.id !== c.id),
                    })
                  }
                />
              ))}
            </ul>
            {next && (
              <button
                type="button"
                className={'quiet ' + below}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const more: Page = await api(
                      base +
                        (shown ? '&' : '?') +
                        'page=' +
                        encodeURIComponent(next),
                    )
                    ask.change({
                      next: more.next,
                      comments: [...comments, ...more.comments],
                    })
                  }, '')
                }
              >
                Show more
              </button>
            )}
            {note}
          </>
        )}
      </Ready>
    </Panel>
  )
}

function Form({ path, details }: { path: string; details: Details }) {
  const [d, set] = useState(details)
  const [kept, keep] = useState(details)
  const { busy, run, clear, note } = useChange()
  const edit = (next: Partial<Details>) => {
    clear()
    set({ ...d, ...next })
  }
  const problem = !d.title.trim()
    ? 'Add a title.'
    : byteLength(d.description) > 5000
      ? 'Shorten the description. Emoji and non-English letters count as more than one character on YouTube.'
      : !fitsYouTube(d.title, d.description)
        ? 'Remove < and > from the title and description.'
        : ''
  return (
    <form
      className="grid grid-cols-1 gap-3.5"
      onSubmit={async (e) => {
        e.preventDefault()
        const { title, description, tags } = d
        const ok = await run(
          () => api(path, { title, description, tags }, 'PUT'),
          'Saved on YouTube.',
        )
        if (ok) keep(d)
      }}
    >
      <label className={field}>
        Title
        <input
          dir="auto"
          maxLength={100}
          value={d.title}
          onChange={(e) => edit({ title: e.target.value })}
        />
      </label>
      <label className={field}>
        Description
        <textarea
          dir="auto"
          rows={5}
          maxLength={5000}
          value={d.description}
          onChange={(e) => edit({ description: e.target.value })}
        />
      </label>
      <Tags values={d.tags} change={(tags) => edit({ tags })} />
      <span role="alert">{problem}</span>
      <button
        className={'primary ' + below}
        disabled={busy || !!problem || d === kept}
      >
        <CloudUpload />
        Save on YouTube
      </button>
      {note}
    </form>
  )
}
export function Words({ path }: { path: string }) {
  const ask = useAsk<Details>(path)
  return (
    <Panel title="Title, description and tags">
      <Ready ask={ask} what="details">
        {(details) => <Form path={path} details={details} />}
      </Ready>
    </Panel>
  )
}

export function Playlists({ path }: { path: string }) {
  const ask = useAsk<{ playlists: Playlist[] }>(path + '/playlists')
  const [chosen, choose] = useState('')
  const { busy, run, clear, note } = useChange()
  return (
    <Panel title="Add to a playlist">
      <Ready ask={ask} what="playlists">
        {({ playlists }) =>
          playlists.length ? (
            <>
              <Choice
                label="Playlist"
                placeholder="Choose a playlist"
                groups={[
                  {
                    options: playlists.map((p) => ({
                      value: p.id,
                      label: p.title || 'Untitled playlist',
                    })),
                  },
                ]}
                value={chosen}
                choose={(id) => {
                  clear()
                  choose(id)
                }}
              />
              <button
                type="button"
                className={'secondary ' + below}
                disabled={busy || !chosen}
                onClick={() =>
                  run(
                    () => api(path + '/playlists', { playlist: chosen }),
                    'Added to the playlist.',
                  )
                }
              >
                <PlaylistAdd />
                Add video
              </button>
              {note}
            </>
          ) : (
            <p className="py-2.5">
              This channel has no playlists. Create one on YouTube first.
            </p>
          )
        }
      </Ready>
    </Panel>
  )
}

const languages = 'en,hi,ar,bn,zh-Hans,zh-Hant,nl,fil,fr,de,gu,id,it,ja,kn,ko,ml,mr,pl,pt,pt-BR,pa,ru,es,es-419,sv,ta,te,th,tr,uk,ur,vi'.split(
  ',',
)
const names = new Intl.DisplayNames(undefined, { type: 'language' })
function languageName(code: string) {
  try {
    return names.of(code) ?? code
  } catch {
    return code
  }
}
function CaptionList({ path }: { path: string }) {
  const ask = useAsk<{ captions: Caption[] }>(path + '/captions')
  return (
    <Ready ask={ask} what="captions">
      {({ captions }) => (
        <ul className="list-disc pl-4.5">
          {captions.map((c) => (
            <li key={c.id}>
              {languageName(c.language)}
              {c.name && ' · ' + c.name}
              {c.automatic && ' · made by YouTube'}
            </li>
          ))}
          {!captions.length && <li>This video has no captions.</li>}
        </ul>
      )}
    </Ready>
  )
}
export function Captions({ path }: { path: string }) {
  // Looking costs some of the day's limit, so it waits until it's asked for.
  const [listed, list] = useState(false)
  const [language, choose] = useState('')
  const [file, pick] = useState<File>()
  const { busy, run, clear, note } = useChange()
  return (
    <Panel title="Captions">
      {listed ? (
        <CaptionList path={path} />
      ) : (
        <button
          type="button"
          className={'quiet ' + below}
          onClick={() => list(true)}
        >
          Show the ones it has
        </button>
      )}
      <Choice
        label="Language"
        placeholder="Choose their language"
        groups={[
          {
            options: languages.map((code) => ({
              value: code,
              label: languageName(code),
            })),
          },
        ]}
        value={language}
        choose={(code) => {
          clear()
          choose(code)
        }}
      />
      <label className={'picker secondary ' + below}>
        <span className="min-w-0 truncate">
          {file?.name ?? 'Choose an SRT or VTT file'}
        </span>
        <input
          type="file"
          aria-label="Caption file"
          accept=".srt,.vtt"
          disabled={busy}
          onChange={(e) => {
            clear()
            pick(e.target.files?.[0])
          }}
        />
      </label>
      <button
        type="button"
        className={'secondary ' + below}
        disabled={busy || !file || !language}
        onClick={() =>
          run(async () => {
            if (file!.size > 500_000)
              throw Error('Choose a caption file of up to 500 KB.')
            await api(path + '/captions', {
              language,
              text: await file!.text(),
            })
          }, 'Sent to YouTube, which may take a few minutes to show them.')
        }
      >
        <CaptionsIcon />
        Add captions
      </button>
      {note}
    </Panel>
  )
}
