import { useRef, type ReactNode } from 'react'
import { PlatformIcon } from '../shared/brand'
import { CoverField, coverOf, coverText, type Footage } from './cover'
import { capitalize, field } from '../shared/page'
import { expired, type Account, type Platform } from '../accounts/accounts'
import { CaptionCount, ReelOptions, ShortOptions } from './options'
import {
  channelsFor,
  platformName,
  sharedText,
  shownText,
  type Channel,
  type Cover,
  type Draft,
  type Text,
} from './draft'

type Stills = {
  // The other platform's image, to use here too.
  other?: Cover | null
  footage?: Footage
  run: (fn: () => Promise<void>) => void
}
function Fields({
  p,
  value,
  edit,
  stills,
}: {
  p: Platform
  value: Partial<Text>
  edit: (next: Partial<Text>) => void
  stills: Stills
}) {
  const still = (
    <CoverField
      p={p}
      value={coverOf(p, value)}
      change={(next) => edit(coverText(p, next))}
      {...stills}
    />
  )
  if (p === 'instagram')
    return (
      <>
        <label className={field}>
          Caption
          <textarea
            dir="auto"
            placeholder="Write your Reel caption…"
            maxLength={2200}
            rows={2}
            value={value.caption}
            onChange={(e) => edit({ caption: e.target.value })}
          />
        </label>
        <CaptionCount text={value.caption ?? ''} />
        {still}
        <ReelOptions value={value} edit={edit} />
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
      </label>
      <label className={field}>
        Description
        <textarea
          dir="auto"
          rows={2}
          placeholder="Tell viewers more about this video…"
          maxLength={5000}
          value={value.description}
          onChange={(e) => edit({ description: e.target.value })}
        />
      </label>
      <div className="grid min-w-0 grid-cols-2 gap-3.5 max-sm:grid-cols-1">
        <label className={field}>
          Visibility
          <select
            value={value.privacy}
            onChange={(e) => edit({ privacy: e.target.value })}
          >
            <option value="">Choose visibility</option>
            {['private', 'unlisted', 'public'].map((v) => (
              <option key={v} value={v}>
                {capitalize(v)}
              </option>
            ))}
          </select>
        </label>
        <label className={field}>
          Made for kids?
          <select
            value={value.audience}
            onChange={(e) => edit({ audience: e.target.value })}
          >
            <option value="">Choose audience</option>
            <option value="kids">Yes</option>
            <option value="general">No</option>
          </select>
        </label>
      </div>
      {still}
      <ShortOptions value={value} edit={edit} />
    </>
  )
}

const pickRow =
  'flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-0.5 py-0.75 pr-1.25 pl-3 '
const pickName =
  'check min-h-8.5 min-w-0 flex-[1_1_150px] cursor-pointer text-ink'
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
  run,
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
  // Runs a step that locks the composer and shows its problems.
  run: Stills['run']
  children?: ReactNode
}) {
  // Brings text back when a channel is unticked or shared by mistake.
  const remembered = useRef<Record<string, Channel['custom']>>({})
  const other = p === 'instagram' ? 'youtube' : 'instagram'
  const stills = {
    other: d[other] ? coverOf(other, shownText(d, other, accounts)) : null,
    footage,
    run,
  }
  const mine = accounts.filter((a) => a.provider === p)
  const picked = channelsFor(d, p, accounts)
  const lost = picked.filter((c) => !mine.some((a) => a.id === c.id))
  const listed =
    mine.length > 1 ||
    (mine.length > 0 && lost.length > 0) ||
    picked.some((c) => c.custom)
  // An only account can't be left out. The platform's own checkbox does that.
  const only = mine.length === 1 && !lost.length
  const live = picked.filter((c) => !lost.includes(c))
  const allCustom = live.length > 0 && live.every((c) => c.custom)
  const all = mine.every((a) => picked.some((c) => c.id === a.id))
  const change = (next: Channel[], id?: string) =>
    edit(
      { channels: [...d.channels.filter((c) => c.provider !== p), ...next] },
      id,
    )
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
  function toggle(id: string, on: boolean) {
    if (on) return change([...picked, add(id)], id)
    remembered.current[id] = picked.find((c) => c.id === id)?.custom ?? null
    change(picked.filter((c) => c.id !== id))
  }
  return (
    <section className="card channel">
      <label className="group strip cursor-pointer has-[input:not(:checked)]:text-muted">
        <input
          type="checkbox"
          // Looks like a switch, at the end of the line.
          className="order-1 ml-auto h-5 w-8.5 flex-none cursor-pointer appearance-none rounded-[10px] bg-[color-mix(in_srgb,var(--ink)_26%,transparent)] p-0.5 transition-[background-color] duration-160 before:block before:size-4 before:rounded-full before:bg-white before:shadow-[0_1px_2px_#0000004d] before:transition-transform before:duration-160 checked:bg-ink checked:before:translate-x-3.5 checked:before:bg-paper"
          checked={d[p]}
          onChange={(e) => edit({ [p]: e.target.checked })}
        />{' '}
        <PlatformIcon name={p} />
        {p === 'instagram' ? 'Instagram Reel' : 'YouTube Short'}
        {d[p] && mine.length === 1 && !listed && (
          <small title={mine[0].label}>{mine[0].label}</small>
        )}
      </label>
      {d[p] && (
        <div className="grid grid-cols-1 gap-3.5 p-4">
          <strong role="alert">{problem}</strong>
          {!problem && advice && <small>{advice}</small>}
          {listed && (
            <div
              className="picks rounded-control border border-line"
              role="group"
              aria-label={platformName[p] + ' accounts'}
            >
              <div className={pickRow + 'justify-between font-[520]'}>
                <span>Post to</span>
                {mine.length > 2 && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() =>
                      change(
                        all
                          ? lost
                          : [
                              ...picked,
                              ...mine
                                .filter(
                                  (a) => !picked.some((c) => c.id === a.id),
                                )
                                .map((a) => add(a.id)),
                            ],
                      )
                    }
                  >
                    {all ? 'Clear all' : 'Select all'}
                  </button>
                )}
              </div>
              {mine.map((a) => {
                const c = picked.find((c) => c.id === a.id)
                return (
                  <div key={a.id} className="border-t border-line">
                    <div className={pickRow}>
                      {only ? (
                        <span className={pickName}>
                          <bdi>{a.label}</bdi>
                        </span>
                      ) : (
                        <label className={pickName}>
                          <input
                            type="checkbox"
                            checked={!!c}
                            onChange={(e) => toggle(a.id, e.target.checked)}
                          />
                          <span className="min-w-0 wrap-anywhere">
                            <bdi>{a.label}</bdi>
                          </span>
                        </label>
                      )}
                      {expired(a) && (
                        <small className="error last:pr-1.75">Reconnect needed</small>
                      )}
                      {c && (
                        <button
                          type="button"
                          className="quiet ml-auto"
                          aria-label={
                            (c.custom ? 'Use shared text for ' : 'Customize ') +
                            a.label
                          }
                          onClick={() => {
                            if (c.custom) remembered.current[a.id] = c.custom
                            customize(
                              a.id,
                              c.custom
                                ? null
                                : (remembered.current[a.id] ??
                                    sharedText(d, p)),
                            )
                          }}
                        >
                          {c.custom ? 'Use shared text' : 'Customize'}
                        </button>
                      )}
                    </div>
                    {c?.custom && (
                      <div
                        className="grid gap-3.5 pt-1 pr-3 pb-3.5 pl-8.75 max-md:pl-3"
                        role="group"
                        aria-label={'Text for ' + a.label}
                      >
                        <Fields
                          p={p}
                          stills={stills}
                          value={c.custom}
                          edit={(next) =>
                            customize(a.id, { ...c.custom, ...next })
                          }
                        />
                      </div>
                    )}
                  </div>
                )
              })}
              {lost.length > 0 && (
                <div className="border-t border-line">
                  <div className={pickRow}>
                    <small className="error last:pr-1.75">
                      {lost.length === 1
                        ? 'An account chosen for this draft is no longer connected.'
                        : lost.length +
                          ' accounts chosen for this draft are no longer connected.'}
                    </small>
                    <button
                      type="button"
                      className="quiet ml-auto"
                      onClick={() =>
                        change(picked.filter((c) => !lost.includes(c)))
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {!allCustom && live.some((c) => c.custom) && (
            <small>The other accounts use this text.</small>
          )}
          {!allCustom && (
            <Fields
              p={p}
              stills={stills}
              value={d}
              edit={(next) => edit(next, live.find((c) => !c.custom)?.id)}
            />
          )}
          {children}
        </div>
      )}
    </section>
  )
}
