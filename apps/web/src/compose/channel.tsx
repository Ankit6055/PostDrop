import { useRef, type ReactNode } from 'react'
import { Choice } from '../shared/choice'
import { PlatformIcon } from '../shared/brand'
import {
  CoverField,
  coverOf,
  coverText,
  toggleLook,
  type Footage,
} from './cover'
import { capitalize, field } from '../shared/page'
import { expired, type Account, type Platform } from '../accounts/accounts'
import { CaptionCount, Room, ReelOptions, ShortOptions } from './options'
import {
  allOwn,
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
  // Whether the video, which images are taken from, is being replaced.
  busy: boolean
}
// Grows with its text from 4 lines to 12, then scrolls. Browsers that can't size
// a field to its text keep the resize handle. Not for every textarea, because
// ui-sdk hides one in each dropdown.
const writing =
  'field-sizing-content min-h-[calc(4lh+16px)] max-h-[min(calc(12lh+16px),50dvh)] supports-[field-sizing:content]:resize-none'
function Fields({
  p,
  value,
  edit,
  stills,
}: {
  p: Platform
  value: Partial<Text>
  edit: (next: Partial<Text>) => void
  // Only for text of its own. The shared images are in a card of their own.
  stills?: Stills
}) {
  const { busy, ...images } = stills ?? {}
  const still = stills && (
    <fieldset className="min-w-0" disabled={busy}>
      <CoverField
        p={p}
        value={coverOf(p, value)}
        change={(next) => edit(coverText(p, next))}
        run={stills.run}
        {...images}
      />
    </fieldset>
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
          groups={[
            {
              options: ['private', 'unlisted', 'public'].map((v) => ({
                value: v,
                label: capitalize(v),
              })),
            },
          ]}
          value={value.privacy}
          choose={(privacy) => edit({ privacy })}
        />
        <Choice
          titled
          label="Made for kids?"
          placeholder="Choose audience"
          groups={[
            {
              options: [
                { value: 'kids', label: 'Yes' },
                { value: 'general', label: 'No' },
              ],
            },
          ]}
          value={value.audience}
          choose={(audience) => edit({ audience })}
        />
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
  busy,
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
  busy: boolean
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
    busy,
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
  const allCustom = allOwn(d, p, accounts)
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
          className={toggleLook}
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
