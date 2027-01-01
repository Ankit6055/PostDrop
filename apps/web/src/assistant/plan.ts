import type { ChatMessage, Plan } from '../../../api/src/assistant/plan'
import { reelDefaults, shortDefaults } from '../../../api/src/publishing/text'
import type { Account, Platform } from '../accounts/accounts'
import { empty, type Snapshot } from '../compose/draft'
import type { Job } from '../publishing/delivery'
import { missing } from '../publishing/missing'

export type { ChatMessage, Plan }

export const timeOf = (at: string) => new Date(at).getTime()
// Whether the clock ever shows that time here. Where clocks go forward, an hour
// is missing, and the browser would take a later one without a word.
const exists = (at: string) => {
  const d = new Date(at)
  return d.getHours() === Number(at.slice(11, 13)) && d.getMinutes() === Number(at.slice(14, 16))
}

// The draft a plan becomes, which Create can open like any other.
export function toDraft(plan: Plan, accounts: Account[], video: string): Snapshot {
  const going = plan.destinations.flatMap(
    ({ account }) => accounts.find((a) => a.id === account) ?? [],
  )
  return {
    ...empty,
    original: video,
    alternate: null,
    instagram: going.some((a) => a.provider === 'instagram'),
    youtube: going.some((a) => a.provider === 'youtube'),
    caption: plan.caption,
    title: plan.title,
    description: plan.description,
    privacy: plan.visibility ?? '',
    audience: plan.kids === null ? '' : plan.kids ? 'kids' : 'general',
    channels: going.map((a) => ({ provider: a.provider, id: a.id, custom: null })),
    reel: { ...reelDefaults, ai: plan.ai, collaborators: plan.collaborators },
    short: { ...shortDefaults, ai: plan.ai, paid: plan.paid, tags: plan.tags },
  }
}

export type Row = {
  account: Account
  at: string | null
  job?: Job
  // Whether it's on its way or out, so nothing about it can change anymore.
  fixed: boolean
}
// What was sent so far decides what the card can still do.
export const rowsOf = (plan: Plan, accounts: Account[], jobs: Job[]): Row[] =>
  plan.destinations.flatMap(({ account: id, at }) => {
    const account = accounts.find((a) => a.id === id)
    if (!account) return []
    const job = jobs.find(
      (j) => j.provider === account.provider && j.external === account.external,
    )
    const fixed =
      !!job && !['scheduled', 'canceled', 'failed'].includes(job.status)
    return [{ account, at, job, fixed }]
  })

// What is still needed before a plan can go out, or nothing.
export function lacking(
  plan: Plan,
  rows: Row[],
  problems: Partial<Record<Platform, string>>,
  now = Date.now(),
) {
  const open = rows.filter((r) => !r.fixed)
  const blocked = open.find((r) => problems[r.account.provider])
  if (blocked) return problems[blocked.account.provider]!
  if (open.some((r) => r.at && !exists(r.at)))
    return 'Clocks go forward then, so that time doesn’t exist. Choose another one.'
  // One that is scheduled keeps its time, which may come at any moment.
  const late = open.some(
    (r) =>
      r.at &&
      !(timeOf(r.at) > now) &&
      !(r.job?.status === 'scheduled' && r.job.due === timeOf(r.at)),
  )
  if (late) return 'Choose a time that’s still ahead.'
  const text = toDraft(plan, [], '')
  for (const { account } of open) {
    const problem = missing(account.provider, text)
    if (problem) return problem
  }
  return ''
}

// Posts of this plan that were canceled outside the chat, by what was sent from
// here. They must not come back by themselves.
export const canceled = (rows: Row[], sent: string[]) =>
  rows.filter((r) => r.job?.status === 'canceled' && sent.includes(r.account.id))

// What the API has to be asked for, to get from what was sent to the plan.
export type Change =
  | { kind: 'post'; row: Row; due?: number }
  | { kind: 'edit' | 'retry'; row: Row; job: Job; due?: number }
  | { kind: 'cancel'; job: Job; label: string }
export function changesFor(
  rows: Row[],
  accounts: Account[],
  jobs: Job[],
  // Whether the card says something else than what was saved.
  unsaved = false,
): Change[] {
  const changes: Change[] = []
  for (const row of rows) {
    if (row.fixed) continue
    const due = row.at ? timeOf(row.at) : undefined
    if (!row.job) changes.push({ kind: 'post', row, due })
    else if (row.job.status !== 'scheduled')
      changes.push({ kind: 'retry', row, job: row.job, due })
    else if (unsaved || row.job.due !== due || row.job.outdated || row.job.dropped)
      changes.push({ kind: 'edit', row, job: row.job, due })
  }
  for (const job of jobs) {
    const account = accounts.find(
      (a) => a.provider === job.provider && a.external === job.external,
    )
    if (
      job.status === 'scheduled' &&
      account &&
      !rows.some((r) => r.account.id === account.id)
    )
      changes.push({ kind: 'cancel', job, label: job.label })
  }
  return changes
}

// Only the words of a conversation go back, since the plan as it is now goes
// along on its own.
export function wordsOf(messages: ChatMessage[]) {
  const words = messages.flatMap((m) => {
    if (m.role === 'system') return []
    const text = m.parts
      .flatMap((p) => {
        if (p.type === 'text') return p.text
        if (p.type === 'tool-plan_post' && p.state === 'output-available')
          return `(Showed a plan.) ${p.output.note}`
        if (p.type === 'tool-save_memory' && p.state === 'output-available')
          return `(Saved: ${p.output.text})`
        return []
      })
      .join('\n')
      .trim()
      .slice(0, 4000)
    return text ? [{ role: m.role, text }] : []
  })
  return words.slice(-20)
}

// Preferences in words, from what was chosen by hand on the card. Each is a
// memory of its own, so that one can be forgotten without the others.
export function preferences(
  plan: Plan,
  chosen: ReadonlySet<'visibility' | 'kids' | 'ai'>,
) {
  return [
    chosen.has('visibility') &&
      !!plan.visibility &&
      `YouTube videos are ${plan.visibility}.`,
    chosen.has('kids') &&
      plan.kids !== null &&
      `YouTube videos are ${plan.kids ? '' : 'not '}made for kids.`,
    chosen.has('ai') &&
      (plan.ai
        ? 'Always label videos as made with AI.'
        : 'Don’t label videos as made with AI.'),
  ].filter((x) => x !== false)
}
