import { useState } from 'react'
import { expired, type Account } from '../accounts/accounts'
import { audienceGroups, visibilityGroups, writing } from '../compose/channel'
import { CaptionCount, Room } from '../compose/options'
import { count, status, type Job } from '../publishing/delivery'
import { PlatformIcon } from '../shared/brand'
import { Choice } from '../shared/choice'
import { CircleCheck, Clapperboard, Scheduled, Send, X } from '../shared/icons'
import { MomentField } from '../shared/moment'
import { field, when } from '../shared/page'
import type { Video } from '../studio/studio'
import {
  changesFor,
  lacking,
  preferences,
  rowsOf,
  timeOf,
  type Plan,
} from './plan'

type Chosen = 'visibility' | 'kids' | 'ai'

// A plan to check, correct and confirm. Nothing goes out before that.
export function PlanCard({
  plan,
  change,
  accounts,
  jobs,
  unsaved,
  video,
  source,
  uploading,
  demo,
  paused,
  busy,
  sending,
  problems,
  confirm,
  open,
  remember,
}: {
  plan: Plan
  change: (next: Plan) => void
  accounts: Account[]
  // Only those of this post.
  jobs: Job[]
  // Whether it was changed since it was last sent or saved.
  unsaved: boolean
  video?: Video
  // Where the video plays from.
  source?: string
  uploading: boolean
  demo: boolean
  paused: boolean
  busy: boolean
  // Whether it's being saved or sent, so how that ends isn't known.
  sending: boolean
  // Why an account didn't take it, by the account's ID.
  problems: Record<string, string>
  confirm: () => void
  // Goes on in Create, with everything else a post can have.
  open: () => void
  // Resolves to whether it was saved.
  remember: (texts: string[]) => Promise<boolean>
}) {
  const [chosen, choose] = useState<ReadonlySet<Chosen>>(new Set())
  const [kept, keep] = useState('')
  const rows = rowsOf(plan, accounts, jobs)
  const loose = rows.filter((r) => !r.fixed)
  const has = (p: string) => rows.some((r) => r.account.provider === p)
  const changes = changesFor(rows, accounts, jobs, unsaved)
  const disconnected = loose.find((r) => expired(r.account))
  const missing = !plan.destinations.length
    ? 'This doesn’t go anywhere now. Say where it should go.'
    : !rows.length
    ? 'None of these accounts is connected anymore. Say where it should go.'
    : changes.length === 0
      ? ''
      : paused
        ? 'Publishing is switched off on PostDrop right now.'
        : uploading
          ? 'You can confirm once your video is uploaded.'
          : !video
            ? 'Add your video to go on.'
            : disconnected
              ? `Reconnect ${disconnected.account.label.trim()} under Accounts first.`
              : lacking(plan, rows, {
                  instagram: video.instagram,
                  youtube: video.youtube,
                })
  const waiting = jobs.some((j) => j.status === 'scheduled')
  const settled =
    !sending && jobs.some((j) => j.status !== 'canceled') && changes.length === 0
  const set = (next: Partial<Plan>, by?: Chosen) => {
    change({ ...plan, ...next })
    if (by) choose(new Set(chosen).add(by))
  }
  const now = loose.filter((r) => !r.at).length
  const wanted = preferences(plan, chosen)
  const words = wanted.join(' ')
  const action =
    waiting && !now
      ? 'Update schedule'
      : now === 0
        ? 'Schedule'
        : now < loose.length || waiting
          ? 'Confirm'
          : demo
            ? 'Simulate now'
            : 'Publish now'
  return (
    <section className="card plan @container scroll-mt-16" aria-label="Your post">
      <div className="strip">
        {settled && <CircleCheck className="text-success" />}
        {/* Takes the focus when the button that was pressed is gone. */}
        <span tabIndex={-1} className="outline-none">
          {sending
            ? 'Sending…'
            : settled
              ? waiting
                ? 'Scheduled'
                : 'Sent'
              : 'Check your post'}
        </span>
        {demo && <small className="ml-auto">Demo · No live publishing</small>}
      </div>
      <fieldset className="grid min-w-0 grid-cols-1 gap-4 p-4" disabled={busy}>
        <div className="flex min-w-0 items-start gap-4">
          <div className="grid aspect-9/16 w-22 flex-none place-items-center overflow-hidden rounded-lg bg-soft text-muted @max-[26em]:hidden">
            {source ? (
              <video
                className="size-full object-cover"
                src={source}
                muted
                playsInline
                preload="metadata"
                aria-label="Your video"
              />
            ) : (
              <Clapperboard className="size-5.5!" />
            )}
          </div>
          <ul className="m-0 grid min-w-0 flex-1 list-none grid-cols-1 gap-3 p-0">
            {rows.map(({ account, at, job, fixed }) => {
              const late =
                !fixed && !!at && !(timeOf(at) > Date.now()) && job?.due !== timeOf(at)
              const name = account.label.trim()
              return (
                <li key={account.id} className="grid min-w-0 grid-cols-1 gap-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <PlatformIcon name={account.provider} />
                    <b className="min-w-0 flex-1">
                      <bdi>{name}</bdi>
                    </b>
                    {job && job.status !== 'canceled' && (
                      <strong className={'status ' + job.status}>{status(job)}</strong>
                    )}
                    {!fixed && rows.length > 1 && (
                      <button
                        type="button"
                        className="menu flex-none"
                        aria-label={'Don’t post to ' + name}
                        onClick={() =>
                          set({
                            destinations: plan.destinations.filter(
                              (d) => d.account !== account.id,
                            ),
                          })
                        }
                      >
                        <X />
                      </button>
                    )}
                  </div>
                  {fixed ? (
                    <small>{when(job!.due)}</small>
                  ) : (
                    <div className="font-[520] *:mt-0 [&_input]:mt-1.5">
                      <MomentField
                        label={
                          <>
                            Starts<span className="sr-only"> for {name}</span>
                          </>
                        }
                        value={at ?? ''}
                        late={late}
                        set={(next) =>
                          set({
                            destinations: plan.destinations.map((d) =>
                              d.account === account.id ? { ...d, at: next || null } : d,
                            ),
                          })
                        }
                      />
                      {!at && (
                        <small className="mt-1 block font-[420]">
                          No time set, so it goes out as soon as you confirm.
                        </small>
                      )}
                    </div>
                  )}
                  {(problems[account.id] || job?.reason) && (
                    <small className="error">{problems[account.id] || job?.reason}</small>
                  )}
                  {job?.link && (
                    <a
                      className="link tap justify-self-start text-caption"
                      href={job.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View post
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
        {loose.length > 0 && (
          <>
            {has('instagram') && (
              <div className="grid gap-1.5">
                <label className={field}>
                  Instagram caption
                  <textarea
                    className={writing + ' min-h-[calc(2lh+16px)]!'}
                    dir="auto"
                    maxLength={2200}
                    placeholder="No caption"
                    value={plan.caption}
                    onChange={(e) => set({ caption: e.target.value })}
                  />
                </label>
                <CaptionCount text={plan.caption} />
              </div>
            )}
            {has('youtube') && (
              <>
                <label className={field}>
                  YouTube title
                  <input
                    dir="auto"
                    maxLength={100}
                    placeholder="Give your Short a title"
                    value={plan.title}
                    onChange={(e) => set({ title: e.target.value })}
                  />
                  <Room text={plan.title} of={100} />
                </label>
                <label className={field}>
                  YouTube description
                  <textarea
                    className={writing + ' min-h-[calc(2lh+16px)]!'}
                    dir="auto"
                    maxLength={5000}
                    placeholder="No description"
                    value={plan.description}
                    onChange={(e) => set({ description: e.target.value })}
                  />
                  <Room text={plan.description} of={5000} />
                </label>
                <div className="grid min-w-0 grid-cols-2 gap-3.5 @max-[26em]:grid-cols-1">
                  <Choice
                    titled
                    label="Visibility"
                    placeholder="Choose visibility"
                    groups={visibilityGroups}
                    value={plan.visibility ?? undefined}
                    choose={(v) =>
                      set({ visibility: v as Plan['visibility'] }, 'visibility')
                    }
                  />
                  <Choice
                    titled
                    label="Made for kids?"
                    placeholder="Choose audience"
                    groups={audienceGroups}
                    value={
                      plan.kids === null ? undefined : plan.kids ? 'kids' : 'general'
                    }
                    choose={(v) => set({ kids: v === 'kids' }, 'kids')}
                  />
                </div>
              </>
            )}
            <div className="grid gap-2">
              <label className="check">
                <input
                  type="checkbox"
                  checked={plan.ai}
                  onChange={(e) => set({ ai: e.target.checked }, 'ai')}
                />
                Label it as made with AI
              </label>
              {has('youtube') && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={plan.paid}
                    onChange={(e) => set({ paid: e.target.checked })}
                  />
                  Label it as a paid promotion on YouTube
                </label>
              )}
              {has('youtube') && plan.tags.length > 0 && (
                <small>Tags: {plan.tags.join(', ')}</small>
              )}
              {has('instagram') && plan.collaborators.length > 0 && (
                <small>With {plan.collaborators.map((x) => '@' + x).join(', ')}</small>
              )}
            </div>
            {words && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-soft py-1 pr-1 pl-3">
                <small className="min-w-0 flex-[1_1_180px]">
                  {kept === words ? 'Saved to memory: ' : 'Use this every time? '}
                  {words}
                </small>
                {kept !== words && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() =>
                      void remember(wanted).then((saved) => saved && keep(words))
                    }
                  >
                    Remember
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
        <small className="mr-auto min-w-0 flex-[1_1_160px]" aria-live="polite">
          {missing ||
            (settled
              ? loose.length
                ? 'Say what to change, or change it here.'
                : ''
              : count(rows.length))}
        </small>
        <button
          type="button"
          className="secondary"
          disabled={busy || !video || !rows.length}
          onClick={open}
        >
          Open in Create
        </button>
        {!settled && (
          <button
            type="button"
            className="primary"
            disabled={busy || !!missing}
            onClick={confirm}
          >
            {now && !waiting ? <Send /> : <Scheduled />}
            {action}
          </button>
        )}
      </div>
    </section>
  )
}
