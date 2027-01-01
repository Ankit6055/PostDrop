import { useId, useRef, type ReactNode } from 'react'
import { longestPost } from '../../../api/src/publishing/text'
import { Choice } from '../shared/choice'
import { PlatformIcon } from '../shared/brand'
import {
  coverOf,
  CoverRow,
  coverText,
  toggleLook,
  type Footage,
} from './cover'
import { capitalize, field } from '../shared/page'
import type { Account, Platform } from '../accounts/accounts'
import { Destinations, OnlyAccount, Several } from './destinations'
import { CaptionCount, Room, ReelOptions, ShortOptions } from './options'
import {
  allOwn,
  channelsFor,
  formatName,
  sharedText,
  type Channel,
  type Draft,
  type Text,
} from './draft'

// Grows with its text from 4 lines to 12, then scrolls. Browsers that can't size
// a field to its text keep the resize handle. Not for every textarea, because
// ui-sdk hides one in each dropdown.
const writing =
  'field-sizing-content min-h-[calc(4lh+16px)] max-h-[min(calc(12lh+16px),50dvh)] supports-[field-sizing:content]:resize-none'
const visibilityGroups = [
  {
    options: ['private', 'unlisted', 'public'].map((v) => ({
      value: v,
      label: capitalize(v),
    })),
  },
]
const viewerGroups = [
  {
    options: [
      { value: 'public', label: 'Anyone' },
      { value: 'connections', label: 'Connections only' },
    ],
  },
]
const audienceGroups = [
  {
    options: [
      { value: 'kids', label: 'Yes' },
      { value: 'general', label: 'No' },
    ],
  },
]

function Fields({
  p,
  value,
  edit,
  footage,
  busy,
  own = false,
}: {
  p: Platform
  value: Partial<Text>
  edit: (next: Partial<Text>) => void
  footage?: Footage
  busy: boolean
  // Whether it's the text of one account. Its image is among it, while the
  // shared one is only on the phone.
  own?: boolean
}) {
  const cover = coverOf(p, value)
  const still = own && (footage || cover) && (
    <CoverRow
      p={p}
      value={cover}
      footage={footage}
      busy={busy}
      change={(next) => edit(coverText(p, next))}
    />
  )
  if (p === 'instagram')
    return (
      <>
        <label className={field}>
          Caption
          <textarea
            className={writing}
            dir="auto"
            placeholder="Write your Reel caption…"
            maxLength={2200}
            value={value.caption}
            onChange={(e) => edit({ caption: e.target.value })}
          />
        </label>
        <CaptionCount text={value.caption ?? ''} />
        {still}
        <ReelOptions value={value} edit={edit} />
      </>
    )
  if (p === 'linkedin')
    return (
      <>
        <label className={field}>
          Text
          <textarea
            className={writing}
            dir="auto"
            placeholder="What do you want to talk about?"
            maxLength={longestPost}
            value={value.commentary ?? ''}
            onChange={(e) => edit({ commentary: e.target.value })}
          />
          <Room text={value.commentary ?? ''} of={longestPost} />
        </label>
        <Choice
          titled
          label="Who can see it"
          placeholder="Choose who can see it"
          groups={viewerGroups}
          value={value.viewers ?? 'public'}
          choose={(viewers) =>
            edit({ viewers: viewers === 'connections' ? viewers : 'public' })
          }
        />
        {still}
      </>
    )
  return (
    <>
      <label className={field}>
        Title
        <input
          dir="auto"
          placeholder="Give your Short a title"
          maxLength={100}
          value={value.title}
          onChange={(e) => edit({ title: e.target.value })}
        />
        <Room text={value.title ?? ''} of={100} />
      </label>
      <label className={field}>
        Description
        <textarea
          className={writing}
          dir="auto"
          placeholder="Tell viewers more about this video…"
          maxLength={5000}
          value={value.description}
          onChange={(e) => edit({ description: e.target.value })}
        />
        <Room text={value.description ?? ''} of={5000} />
      </label>
      <div className="grid min-w-0 grid-cols-2 gap-3.5 max-sm:grid-cols-1">
        <Choice
          titled
          label="Visibility"
          placeholder="Choose visibility"
          groups={visibilityGroups}
          value={value.privacy}
          choose={(privacy) => edit({ privacy })}
        />
        <Choice
          titled
          label="Made for kids?"
          placeholder="Choose audience"
          groups={audienceGroups}
          value={value.audience}
          choose={(audience) => edit({ audience })}
        />
      </div>
      {still}
      <ShortOptions value={value} edit={edit} />
    </>
  )
}

// One platform in the composer: whether to post there, to which accounts, and
// with what text.
export function ChannelCard({
  p,
  d,
  edit,
  accounts,
  problem,
  advice,
  footage,
  busy,
  lead,
  children,
}: {
  p: Platform
  d: Draft
  // Names the account when the change is to its own text.
  edit: (next: Partial<Draft>, id?: string) => void
  accounts: Account[]
  problem?: string
  // Something the platform may object to.
  advice?: string
  footage?: Footage
  // Whether the video, which images are taken from, is being replaced.
  busy: boolean
  // Whether the children answer the problem, and so belong next to it.
  lead?: boolean
  children?: ReactNode
}) {
  // Brings text back when a channel is unticked or shared by mistake.
  const remembered = useRef<Record<string, Channel['custom']>>({})
  const mine = accounts.filter((a) => a.provider === p)
  const picked = channelsFor(d, p, accounts)
  const lost = picked.filter((c) => !mine.some((a) => a.id === c.id))
  const live = picked.filter((c) => !lost.includes(c))
  // An only account can't be left out. The platform's own switch does that.
  const only = mine.length === 1 && !lost.length
  const allCustom = allOwn(d, p, accounts)
  const sharing = mine.filter((a) => live.some((c) => c.id === a.id && !c.custom))
  const card = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const goes = useRef<HTMLInputElement>(null)
  const heading = useId()
  function change(next: Channel[], id?: string) {
    for (const c of picked)
      if (!next.some((x) => x.id === c.id)) remembered.current[c.id] = c.custom
    edit(
      { channels: [...d.channels.filter((c) => c.provider !== p), ...next] },
      id,
    )
  }
  const customize = (id: string, custom: Channel['custom']) =>
    change(
      picked.map((c) => (c.id === id ? { ...c, custom } : c)),
      id,
    )
  const add = (id: string): Channel => ({
    provider: p,
    id,
    custom: remembered.current[id] ?? null,
  })
  return (
    <section ref={card} className="card channel @container">
      <div className="strip flex-wrap has-[>input:not(:checked)]:text-muted @min-[26em]:flex-nowrap">
        {/* As wide on both cards, so that the accounts after it line up. */}
        <span
          id={heading}
          className="flex min-w-[9.75em] flex-none items-center gap-2.5"
        >
          <PlatformIcon name={p} />
          {formatName[p]}
        </span>
        {d[p] &&
          (only ? (
            <OnlyAccount account={mine[0]} />
          ) : (
            mine.length > 0 && (
              <Destinations
                p={p}
                mine={mine}
                picked={picked}
                trigger={trigger}
                toggle={(id, on) =>
                  on
                    ? change([...picked, add(id)], id)
                    : change(picked.filter((c) => c.id !== id))
                }
                toggleAll={(on) =>
                  change(
                    on
                      ? [
                          ...picked,
                          ...mine
                            .filter((a) => !picked.some((c) => c.id === a.id))
                            .map((a) => add(a.id)),
                        ]
                      : lost,
                  )
                }
                customize={(id) =>
                  customize(id, remembered.current[id] ?? sharedText(d, p))
                }
                toText={(id) =>
                  card.current
                    ?.querySelector<HTMLElement>(
                      `[data-account="${CSS.escape(id)}"] :is(input, textarea)`,
                    )
                    ?.focus()
                }
              />
            )
          ))}
        <input
          ref={goes}
          aria-labelledby={heading}
          type="checkbox"
          className={toggleLook}
          checked={!!d[p]}
          onChange={(e) => edit({ [p]: e.target.checked })}
        />
      </div>
      {d[p] && (
        <div className="grid grid-cols-1 gap-3.5 p-4">
          <strong role="alert">{problem}</strong>
          {!problem && advice && <small>{advice}</small>}
          {lead && children}
          {lost.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded-control bg-soft py-0.75 pr-1.25 pl-3">
              <small className="error min-w-0 flex-[1_1_200px]">
                {lost.length === 1
                  ? 'An account chosen for this draft is no longer connected.'
                  : lost.length +
                    ' accounts chosen for this draft are no longer connected.'}
              </small>
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  goes.current?.focus({ preventScroll: true })
                  change(live)
                }}
              >
                Remove
              </button>
            </div>
          )}
          {sharing.length > 0 && sharing.length < live.length && (
            <small className="flex min-w-0 gap-1">
              <span className="flex-none">Text for</span>
              <Several of={sharing} mine={mine} />
            </small>
          )}
          {!allCustom && (
            <Fields
              p={p}
              busy={busy}
              value={d}
              edit={(next) => edit(next, live.find((c) => !c.custom)?.id)}
            />
          )}
          {mine.map((a) => {
            const custom = live.find((c) => c.id === a.id)?.custom
            return (
              custom && (
                <div
                  key={a.id}
                  data-account={a.id}
                  className="min-w-0 rounded-control border border-line"
                  role="group"
                  aria-label={'Text for ' + a.label}
                >
                  <div className="flex flex-wrap items-center gap-x-2.5 border-b border-line py-0.75 pr-1.25 pl-3">
                    <small className="min-w-0 flex-[1_1_150px] wrap-anywhere">
                      Text for <bdi className="text-ink">{a.label.trim()}</bdi>
                    </small>
                    <button
                      type="button"
                      className="quiet ml-auto"
                      aria-label={'Use shared text for ' + a.label}
                      onClick={() => {
                        remembered.current[a.id] = custom
                        ;(trigger.current ?? goes.current)?.focus({
                          preventScroll: true,
                        })
                        customize(a.id, null)
                      }}
                    >
                      Use shared text
                    </button>
                  </div>
                  <div className="grid gap-3.5 p-3">
                    <Fields
                      own
                      p={p}
                      footage={footage}
                      busy={busy}
                      value={custom}
                      edit={(next) => customize(a.id, { ...custom, ...next })}
                    />
                  </div>
                </div>
              )
            )
          })}
          {!lead && children}
        </div>
      )}
    </section>
  )
}
